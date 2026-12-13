import { pathToFileURL } from "node:url";
import express from "express";
import session from "express-session";

import * as authService from "./auth/authService.js";
import * as medicationService from "./catalog/medicationService.js";
import * as dispensingService from "./transactions/dispensingService.js";
import * as stockService from "./transactions/stockService.js";
import * as userService from "./admin/userService.js";
import * as reportsService from "./admin/reportsService.js";
import { setDbPath } from "./db.js";
import { UnauthorizedError, ValidationError } from "./errors.js";
import { parseStrictInt } from "./validation.js";

function parseRouteId(raw, label = "المعرّف") {
  return parseStrictInt(raw, `${label} غير صحيح`);
}

function optionalIntArg(req, name) {
  const raw = req.query[name];
  if (raw === undefined || raw === "") {
    return null;
  }
  return parseStrictInt(raw, `قيمة المعامل ${name} يجب أن تكون رقماً صحيحاً`);
}

function bodyOf(req) {
  if (req.body === undefined || req.body === null) {
    return {};
  }
  if (typeof req.body !== "object" || Array.isArray(req.body)) {
    throw new ValidationError("صيغة البيانات المرسلة غير صحيحة");
  }
  return req.body;
}

export function createApp(dbPath = null) {
  const app = express();

  if (dbPath) {
    setDbPath(dbPath);
  }

  app.use(express.json());
  app.use(
    session({
      secret: process.env.PHARMACARE_SECRET || "pharmacare-session-secret",
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: "lax",
      },
    })
  );

  function loginRequired(...roles) {
    return (req, _res, next) => {
      const userId = req.session?.userId;
      // Reload user per request so accounts deactivated mid-session are rejected immediately
      const user = userId ? authService.getActiveUser(userId) : null;
      if (!user) {
        if (req.session) {
          req.session.destroy(() => {});
        }
        throw new UnauthorizedError();
      }
      if (roles.length > 0) {
        authService.checkRole(user, ...roles);
      }
      req.user = user;
      return next();
    };
  }

  app.post("/api/login", (req, res, next) => {
    const data = bodyOf(req);
    const user = authService.login(data.username, data.password);
    req.session.regenerate((err) => {
      if (err) {
        return next(err);
      }
      req.session.userId = user.user_id;
      return res.json({ message: "تم تسجيل الدخول", user });
    });
  });

  app.post("/api/logout", (req, res) => {
    req.session.destroy(() => {
      res.json({ message: "تم تسجيل الخروج" });
    });
  });

  app.get("/api/me", loginRequired(), (req, res) => {
    res.json(req.user);
  });

  // Registered before /:medicationId so "search" is not treated as an ID
  app.get("/api/medications/search", loginRequired("Admin", "Pharmacist"), (req, res) => {
    const query = typeof req.query.q === "string" ? req.query.q : "";
    res.json(medicationService.searchMedications(query));
  });

  app.get("/api/medications", loginRequired("Admin", "Pharmacist"), (_req, res) => {
    res.json(medicationService.listMedications());
  });

  app.get("/api/medications/:medicationId", loginRequired("Admin", "Pharmacist"), (req, res) => {
    const medicationId = parseRouteId(req.params.medicationId, "معرّف الدواء");
    res.json(medicationService.getMedication(medicationId));
  });

  app.post("/api/medications", loginRequired("Admin"), (req, res) => {
    res.status(201).json(medicationService.createMedication(bodyOf(req)));
  });

  app.put("/api/medications/:medicationId", loginRequired("Admin"), (req, res) => {
    const medicationId = parseRouteId(req.params.medicationId, "معرّف الدواء");
    res.json(medicationService.updateMedication(medicationId, bodyOf(req)));
  });

  app.delete("/api/medications/:medicationId", loginRequired("Admin"), (req, res) => {
    const medicationId = parseRouteId(req.params.medicationId, "معرّف الدواء");
    medicationService.deleteMedication(medicationId);
    res.json({ message: "تم حذف الدواء" });
  });

  app.post("/api/dispense", loginRequired("Admin", "Pharmacist"), (req, res) => {
    const data = bodyOf(req);
    const result = dispensingService.dispense(data.medication_id, req.user.user_id, data.quantity);
    res.status(201).json({ message: "تم الصرف بنجاح", ...result });
  });

  app.post("/api/stock-movements", loginRequired("Admin"), (req, res) => {
    const data = bodyOf(req);
    const result = stockService.recordMovement(
      data.medication_id,
      req.user.user_id,
      data.movement_type,
      data.quantity
    );
    res.status(201).json(result);
  });

  app.get("/api/stock-movements", loginRequired("Admin"), (req, res) => {
    const medicationId = optionalIntArg(req, "medication_id");
    const movementType = typeof req.query.type === "string" && req.query.type !== "" ? req.query.type : null;
    res.json(stockService.listMovements(medicationId, movementType));
  });

  app.get("/api/users", loginRequired("Admin"), (_req, res) => {
    res.json(userService.listUsers());
  });

  app.post("/api/users", loginRequired("Admin"), (req, res) => {
    res.status(201).json(userService.createUser(bodyOf(req)));
  });

  app.put("/api/users/:userId", loginRequired("Admin"), (req, res) => {
    const userId = parseRouteId(req.params.userId, "معرّف المستخدم");
    res.json(userService.updateUser(userId, bodyOf(req)));
  });

  app.patch("/api/users/:userId/status", loginRequired("Admin"), (req, res) => {
    const userId = parseRouteId(req.params.userId, "معرّف المستخدم");
    const data = bodyOf(req);
    const isActive = data.is_active;
    if (!Object.hasOwn(data, "is_active") || (typeof isActive !== "boolean" && isActive !== 0 && isActive !== 1)) {
      throw new ValidationError("حقل is_active مطلوب ويجب أن يكون قيمة منطقية");
    }
    res.json(userService.setActive(userId, Boolean(isActive), req.user.user_id));
  });

  app.get("/api/dispensing-orders", loginRequired("Admin", "Pharmacist"), (req, res) => {
    let userFilter = optionalIntArg(req, "user_id");
    if (req.user.role === "Pharmacist") {
      userFilter = req.user.user_id;
    }
    const dateFrom = typeof req.query.from === "string" && req.query.from !== "" ? req.query.from : null;
    const dateTo = typeof req.query.to === "string" && req.query.to !== "" ? req.query.to : null;
    res.json(
      reportsService.dispensingLog({
        dateFrom,
        dateTo,
        medicationId: optionalIntArg(req, "medication_id"),
        userId: userFilter,
      })
    );
  });

  app.use((err, _req, res, _next) => {
    if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
      return res.status(400).json({ error: "صيغة JSON غير صالحة" });
    }
    if (err?.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    console.error(err);
    return res.status(500).json({ error: "خطأ داخلي في الخادم" });
  });

  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 5000;
  createApp().listen(port, "127.0.0.1", () => {
    console.log(`PharmaCare API listening on http://127.0.0.1:${port}`);
  });
}

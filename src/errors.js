export class ValidationError extends Error {
  constructor(message = "بيانات غير صالحة") {
    super(message);
    this.name = "ValidationError";
    this.statusCode = 400;
  }
}

export class UnauthorizedError extends Error {
  constructor(message = "يجب تسجيل الدخول أولاً") {
    super(message);
    this.name = "UnauthorizedError";
    this.statusCode = 401;
  }
}

export class PermissionDenied extends Error {
  constructor(message = "ليس لديك صلاحية لتنفيذ هذه العملية") {
    super(message);
    this.name = "PermissionDenied";
    this.statusCode = 403;
  }
}

export class NotFoundError extends Error {
  constructor(message = "السجل غير موجود") {
    super(message);
    this.name = "NotFoundError";
    this.statusCode = 404;
  }
}

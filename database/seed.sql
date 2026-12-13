-- sample data for manual testing (passwords are set by src/seed.js, not here)
INSERT INTO Medications (code, name, strength, batch_number, expiry_date, quantity, reorder_level) VALUES
('PAN-500-A', 'Panadol', '500 mg', 'B2301', '2027-08-31', 120, 20),
('AMX-250-A', 'Amoxicillin', '250 mg', 'B1177', '2027-03-15', 15, 20),
('IBU-400-A', 'Ibuprofen', '400 mg', 'B0942', '2026-01-10', 60, 10),
('OMP-20-A',  'Omeprazole', '20 mg', 'B5520', '2028-02-01', 0, 5),
('VTD-1000',  'Vitamin D3', '1000 IU', 'B7781', '2027-11-30', 200, 30);

const db = require("../data/db");

const insertBooking = db.prepare(`
  INSERT INTO appointments (
    specialty,
    doctor,
    appointmentDateTime,
    patientName,
    patientPhone,
    patientEmail,
    status
  )
  VALUES (?, ?, ?, ?, ?, ?, ?)
`);
const getBookingById = db.prepare("SELECT * FROM appointments WHERE id = ?");
const getBookingByStripeSessionId = db.prepare(
  "SELECT * FROM appointments WHERE stripeSessionId = ?"
);
const setStripeSessionIdStatement = db.prepare(`
  UPDATE appointments
  SET stripeSessionId = ?
  WHERE id = ?
`);
const getBookingsByEmailStatement = db.prepare(`
  SELECT * FROM appointments
  WHERE lower(patientEmail) = lower(?)
  ORDER BY createdAt DESC, id DESC
`);
const getBookingsByDateStatement = db.prepare(`
  SELECT * FROM appointments
  WHERE substr(appointmentDateTime, 1, 10) = ?
  ORDER BY appointmentDateTime
`);
const updateBookingStatus = db.prepare(`
  UPDATE appointments
  SET status = ?
  WHERE id = ?
`);
const cancelBookingForEmailStatement = db.prepare(`
  UPDATE appointments
  SET status = 'Cancelled'
  WHERE id = ? AND lower(patientEmail) = lower(?) AND status <> 'Cancelled'
`);

function createBooking(booking) {
  const result = insertBooking.run(
    booking.specialty,
    booking.doctor,
    booking.appointmentDateTime,
    booking.patientName,
    booking.patientPhone,
    booking.patientEmail,
    "Pending"
  );
  return getBookingById.get(Number(result.lastInsertRowid));
}

function getBookingByCheckoutSessionId(sessionId) {
  return getBookingByStripeSessionId.get(sessionId);
}

function setCheckoutSessionId(id, sessionId) {
  const result = setStripeSessionIdStatement.run(sessionId, id);
  return result.changes > 0;
}

function getBookingsByEmail(email) {
  return getBookingsByEmailStatement.all(email);
}

function getBookingsByDate(date) {
  return getBookingsByDateStatement.all(date);
}

function updateStatus(id, status) {
  const result = updateBookingStatus.run(status, id);
  return result.changes > 0;
}

function cancelBookingForEmail(id, email) {
  const result = cancelBookingForEmailStatement.run(id, email);
  return result.changes > 0;
}

module.exports = {
  createBooking,
  getBookingByCheckoutSessionId,
  setCheckoutSessionId,
  getBookingsByEmail,
  getBookingsByDate,
  updateStatus,
  cancelBookingForEmail,
};

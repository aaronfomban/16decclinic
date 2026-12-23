const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const express = require("express");
const session = require("express-session");

const testSecretKey = "sk_test_fake_node_test_only";
let tempDirectory;
let database;
let appointmentService;
let fakePayments;
let retrieveCalls;
let server;
let baseUrl;

before(async () => {
  tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "clinic-payment-tests-"));
  process.env.DB_PATH = path.join(tempDirectory, "appointments.db");
  process.env.STRIPE_SECRET_KEY = testSecretKey;
  process.env.SESSION_SECRET = "payment-test-session-secret";

  database = require("../data/db");
  appointmentService = require("../services/appointmentService");
  fakePayments = new Map();
  retrieveCalls = [];

  const fakeStripe = {
    checkout: {
      sessions: {
        async retrieve(sessionId) {
          retrieveCalls.push(sessionId);
          const paymentStatus = fakePayments.get(sessionId);
          if (!paymentStatus) {
            throw new Error("Unexpected fake Checkout Session id.");
          }
          return { payment_status: paymentStatus };
        },
      },
    },
  };
  const createBookingSuccessRouter = require("../routes/bookingSuccess");
  const app = express();
  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "..", "views"));
  app.use(
    session({
      secret: process.env.SESSION_SECRET,
      resave: false,
      saveUninitialized: false,
    })
  );
  app.use((req, res, next) => {
    res.locals.currentUser = req.session.user || null;
    next();
  });
  app.use(
    "/booking-success",
    createBookingSuccessRouter((secretKey) => {
      assert.equal(secretKey, testSecretKey);
      return fakeStripe;
    })
  );

  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (database) {
    database.close();
  }
  if (tempDirectory) {
    fs.rmSync(tempDirectory, { recursive: true, force: true });
  }
});

function createPendingAppointment(sessionId, email) {
  const appointment = appointmentService.createBooking({
    specialty: "ENT",
    doctor: "Dr. Omar Khan",
    appointmentDateTime: "2027-01-05T10:00:00",
    patientName: "Payment Test Patient",
    patientPhone: "0501234567",
    patientEmail: email,
  });
  assert.equal(appointment.status, "Pending");
  assert.equal(
    appointmentService.setCheckoutSessionId(appointment.id, sessionId),
    true
  );
  return appointment;
}

async function loadSuccessPage(sessionId) {
  return fetch(
    `${baseUrl}/booking-success?session_id=${encodeURIComponent(sessionId)}`
  );
}

test("a paid Checkout Session changes its appointment to Booked", async () => {
  const sessionId = "cs_test_paid_case";
  createPendingAppointment(sessionId, "paid@example.test");
  fakePayments.set(sessionId, "paid");

  const response = await loadSuccessPage(sessionId);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Payment received\. Your appointment is confirmed/);
  assert.equal(
    appointmentService.getBookingByCheckoutSessionId(sessionId).status,
    "Booked"
  );
  assert.deepEqual(retrieveCalls, [sessionId]);
});

test("an unpaid Checkout Session leaves its appointment Pending", async () => {
  const sessionId = "cs_test_unpaid_case";
  createPendingAppointment(sessionId, "unpaid@example.test");
  fakePayments.set(sessionId, "unpaid");

  const response = await loadSuccessPage(sessionId);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Payment not completed/);
  assert.equal(
    appointmentService.getBookingByCheckoutSessionId(sessionId).status,
    "Pending"
  );
});

test("an unknown Checkout Session id changes no appointments", async () => {
  const appointmentsBefore = database
    .prepare(
      "SELECT id, status, stripeSessionId FROM appointments ORDER BY id"
    )
    .all();
  const retrieveCountBefore = retrieveCalls.length;

  const response = await loadSuccessPage("cs_test_unknown_case");
  assert.equal(response.status, 200);
  assert.match(await response.text(), /could not find an appointment/i);
  assert.deepEqual(
    database
      .prepare(
        "SELECT id, status, stripeSessionId FROM appointments ORDER BY id"
      )
      .all(),
    appointmentsBefore
  );
  assert.equal(retrieveCalls.length, retrieveCountBefore);
});

test("loading the success page twice leaves one Booked appointment", async () => {
  const sessionId = "cs_test_repeat_case";
  createPendingAppointment(sessionId, "repeat@example.test");
  fakePayments.set(sessionId, "paid");

  const firstResponse = await loadSuccessPage(sessionId);
  const secondResponse = await loadSuccessPage(sessionId);
  assert.equal(firstResponse.status, 200);
  assert.equal(secondResponse.status, 200);
  assert.equal(
    database
      .prepare(
        "SELECT COUNT(*) AS count FROM appointments WHERE stripeSessionId = ? AND status = 'Booked'"
      )
      .get(sessionId).count,
    1
  );
});

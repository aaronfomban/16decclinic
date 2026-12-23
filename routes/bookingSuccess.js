const express = require("express");
const Stripe = require("stripe");
const appointmentService = require("../services/appointmentService");

function renderResult(res, options = {}) {
  res.render("booking-success", {
    clinicName: "Lakeside Medical Clinic",
    area: "JLT, Dubai",
    phone: "+971 4 555 0100",
    paymentVerified: false,
    appointment: null,
    message: "Payment not completed. Your appointment remains Pending.",
    ...options,
  });
}

function createBookingSuccessRouter(
  createStripeClient = (secretKey) => new Stripe(secretKey)
) {
  const router = express.Router();

  router.get("/", async (req, res) => {
    const sessionId =
      typeof req.query.session_id === "string" ? req.query.session_id : "";
    const appointment = sessionId
      ? appointmentService.getBookingByCheckoutSessionId(sessionId)
      : undefined;

    if (!appointment) {
      return renderResult(res, {
        message:
          "We could not find an appointment for this checkout. Payment is not confirmed.",
      });
    }

    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey || !secretKey.startsWith("sk_test_")) {
      return renderResult(res, {
        appointment,
        message:
          "Payment could not be verified because Stripe test payments are not configured. Your appointment remains Pending.",
      });
    }

    try {
      const stripe = createStripeClient(secretKey);
      const checkoutSession = await stripe.checkout.sessions.retrieve(sessionId);
      if (checkoutSession.payment_status !== "paid") {
        return renderResult(res, { appointment });
      }

      if (!appointmentService.updateStatus(appointment.id, "Booked")) {
        throw new Error("Could not update the appointment after payment.");
      }
      return renderResult(res, {
        paymentVerified: true,
        appointment: { ...appointment, status: "Booked" },
        message: "Payment received. Your appointment is confirmed.",
      });
    } catch {
      console.error("Unable to verify Stripe Checkout session.");
      return renderResult(res, {
        appointment,
        message:
          "We could not verify the payment yet. Your appointment remains Pending; please contact the clinic if you completed checkout.",
      });
    }
  });

  return router;
}

module.exports = createBookingSuccessRouter;

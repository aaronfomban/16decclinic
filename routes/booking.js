const express = require("express");
const Stripe = require("stripe");
const appointmentService = require("../services/appointmentService");

const router = express.Router();

const doctorsBySpecialty = {
  "General Physician": ["Dr. Sara Ahmed"],
  ENT: ["Dr. Omar Khan"],
  Dentist: ["Dr. Lina Haddad"],
  Cardiologist: ["Dr. Raj Mehta"],
};
const specialties = Object.keys(doctorsBySpecialty);
const timeSlots = [];

for (let minutes = 9 * 60; minutes <= 21 * 60; minutes += 30) {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  timeSlots.push(
    `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`
  );
}

function todayAsDateInput() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function renderBooking(res, options = {}) {
  res.render("booking", {
    clinicName: "Lakeside Medical Clinic",
    area: "JLT, Dubai",
    phone: "+971 4 555 0100",
    specialties,
    doctorsBySpecialty,
    timeSlots,
    minDate: todayAsDateInput(),
    values: {},
    errors: [],
    initialStep: 1,
    confirmed: false,
    paymentError: "",
    ...options,
  });
}

function getStripeConfiguration() {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey || !secretKey.startsWith("sk_test_")) {
    return {
      error:
        "Stripe test payments are not configured. Set STRIPE_SECRET_KEY to a sandbox key beginning with sk_test_. Your appointment is saved as Pending.",
    };
  }

  let baseUrl;
  try {
    baseUrl = new URL(process.env.BASE_URL);
  } catch {
    return {
      error:
        "Checkout is unavailable because BASE_URL is not configured as an absolute URL. Your appointment is saved as Pending.",
    };
  }

  if (baseUrl.protocol !== "http:" && baseUrl.protocol !== "https:") {
    return {
      error:
        "Checkout is unavailable because BASE_URL must use HTTP or HTTPS. Your appointment is saved as Pending.",
    };
  }

  return {
    stripe: new Stripe(secretKey),
    baseUrl: baseUrl.origin,
  };
}

function formString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function validateBooking(body, patientEmail) {
  body = body && typeof body === "object" ? body : {};
  const values = {
    specialty: formString(body.specialty),
    doctor: formString(body.doctor),
    date: formString(body.date),
    time: formString(body.time),
    patientName: formString(body.patientName),
    phone: formString(body.phone),
    email: patientEmail || formString(body.email),
  };
  const errors = [];
  let initialStep = 5;

  if (!specialties.includes(values.specialty)) {
    errors.push("Choose a valid specialty.");
    initialStep = 1;
  }
  if (
    !doctorsBySpecialty[values.specialty] ||
    !doctorsBySpecialty[values.specialty].includes(values.doctor)
  ) {
    errors.push("Choose a doctor for the selected specialty.");
    initialStep = Math.min(initialStep, 2);
  }

  const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(values.date);
  let appointmentDate;
  if (dateParts) {
    appointmentDate = new Date(
      Date.UTC(Number(dateParts[1]), Number(dateParts[2]) - 1, Number(dateParts[3]))
    );
    if (
      appointmentDate.getUTCFullYear() !== Number(dateParts[1]) ||
      appointmentDate.getUTCMonth() !== Number(dateParts[2]) - 1 ||
      appointmentDate.getUTCDate() !== Number(dateParts[3])
    ) {
      appointmentDate = undefined;
    }
  }
  if (!appointmentDate || values.date < todayAsDateInput()) {
    errors.push("Choose a valid date that is today or later.");
    initialStep = Math.min(initialStep, 3);
  } else if (appointmentDate.getUTCDay() === 0) {
    errors.push("Appointments are not available on Sundays.");
    initialStep = Math.min(initialStep, 3);
  }
  if (!timeSlots.includes(values.time)) {
    errors.push("Choose a valid appointment time between 9am and 9pm.");
    initialStep = Math.min(initialStep, 3);
  }

  if (values.patientName.length < 2 || values.patientName.length > 100) {
    errors.push("Enter a patient name between 2 and 100 characters.");
    initialStep = Math.min(initialStep, 4);
  }
  const phoneDigits = values.phone.replace(/\D/g, "");
  if (
    !/^\+?[0-9\s().-]+$/.test(values.phone) ||
    phoneDigits.length < 7 ||
    phoneDigits.length > 15
  ) {
    errors.push("Enter a valid phone number.");
    initialStep = Math.min(initialStep, 4);
  }
  if (
    values.email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)
  ) {
    errors.push("Enter a valid email address.");
    initialStep = Math.min(initialStep, 4);
  }

  return { values, errors, initialStep };
}

router.get("/", (req, res) => {
  renderBooking(res, {
    values: { email: req.session.user ? req.session.user.email : "" },
  });
});

router.post("/", async (req, res) => {
  const patientEmail = req.session.user ? req.session.user.email : "";
  const { values, errors, initialStep } = validateBooking(req.body, patientEmail);
  if (errors.length > 0) {
    return renderBooking(res, { values, errors, initialStep });
  }

  const savedBooking = appointmentService.createBooking({
    specialty: values.specialty,
    doctor: values.doctor,
    appointmentDateTime: `${values.date}T${values.time}:00`,
    patientName: values.patientName,
    patientPhone: values.phone,
    patientEmail: values.email,
  });

  const stripeConfiguration = getStripeConfiguration();
  if (stripeConfiguration.error) {
    return renderBooking(res, {
      confirmed: true,
      paymentError: stripeConfiguration.error,
      booking: {
        ...savedBooking,
        date: savedBooking.appointmentDateTime.slice(0, 10),
        time: savedBooking.appointmentDateTime.slice(11, 16),
      },
    });
  }

  try {
    const checkoutSession =
      await stripeConfiguration.stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: values.email,
        line_items: [
          {
            price_data: {
              currency: "aed",
              product_data: {
                name: "Refundable consultation deposit",
                description:
                  "Refundable AED 100 deposit for a clinic consultation",
              },
              unit_amount: 10000,
            },
            quantity: 1,
          },
        ],
        success_url: `${stripeConfiguration.baseUrl}/booking-success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${stripeConfiguration.baseUrl}/booking`,
      });

    if (!checkoutSession.url) {
      throw new Error("Stripe did not return a Checkout URL.");
    }

    if (
      !appointmentService.setCheckoutSessionId(
        savedBooking.id,
        checkoutSession.id
      )
    ) {
      throw new Error("Could not save the Stripe Checkout session reference.");
    }
    return res.redirect(303, checkoutSession.url);
  } catch {
    console.error("Unable to create or save Stripe Checkout session.");
    return renderBooking(res, {
      confirmed: true,
      paymentError:
        "We could not start secure checkout. Your appointment is saved as Pending; please try again or contact the clinic.",
      booking: {
        ...savedBooking,
        date: savedBooking.appointmentDateTime.slice(0, 10),
        time: savedBooking.appointmentDateTime.slice(11, 16),
      },
    });
  }
});

module.exports = router;

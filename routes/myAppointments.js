const express = require("express");
const appointmentService = require("../services/appointmentService");
const requireLogin = require("../middleware/requireLogin");

const router = express.Router();

router.use(requireLogin);

router.get("/", (req, res) => {
  res.render("my-appointments", {
    clinicName: "Lakeside Medical Clinic",
    area: "JLT, Dubai",
    phone: "+971 4 555 0100",
    appointments: appointmentService.getBookingsByEmail(req.session.user.email),
    cancelled: req.query.cancelled === "1",
  });
});

router.post("/:id/cancel", (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) {
    return res.sendStatus(404);
  }

  const cancelled = appointmentService.cancelBookingForEmail(
    id,
    req.session.user.email
  );
  if (!cancelled) {
    return res.sendStatus(404);
  }

  return res.redirect("/my-appointments?cancelled=1");
});

module.exports = router;

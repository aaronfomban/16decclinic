const express = require("express");
const bcrypt = require("bcryptjs");
const userService = require("../services/userService");

const router = express.Router();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function renderAuth(res, mode, options = {}) {
  res.status(options.status || 200).render("auth", {
    clinicName: "Lakeside Medical Clinic",
    area: "JLT, Dubai",
    phone: "+971 4 555 0100",
    mode,
    email: "",
    errors: [],
    ...options,
  });
}

function establishSession(req, email) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) {
        reject(error);
        return;
      }
      req.session.user = { email };
      req.session.save((saveError) => {
        if (saveError) {
          reject(saveError);
          return;
        }
        resolve();
      });
    });
  });
}

router.get("/register", (req, res) => {
  if (req.session.user) {
    return res.redirect("/my-appointments");
  }
  return renderAuth(res, "register");
});

router.post("/register", async (req, res) => {
  if (req.session.user) {
    return res.redirect("/my-appointments");
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const email = normalizeEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  const errors = [];

  if (email.length > 254 || !emailPattern.test(email)) {
    errors.push("Enter a valid email address.");
  }
  if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
    errors.push("Password must be at least 8 characters and no more than 72 bytes.");
  }
  if (errors.length) {
    return renderAuth(res, "register", { email, errors, status: 400 });
  }

  const passwordHash = await bcrypt.hash(password, 12);
  if (!userService.createUser(email, passwordHash)) {
    return renderAuth(res, "register", {
      email,
      errors: ["An account with that email already exists."],
      status: 409,
    });
  }

  await establishSession(req, email);
  return res.redirect("/my-appointments");
});

router.get("/login", (req, res) => {
  if (req.session.user) {
    return res.redirect("/my-appointments");
  }
  return renderAuth(res, "login");
});

router.post("/login", async (req, res) => {
  if (req.session.user) {
    return res.redirect("/my-appointments");
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const email = normalizeEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  const user = email.length <= 254 ? userService.getUserByEmail(email) : undefined;
  const passwordMatches = user
    ? await bcrypt.compare(password, user.passwordHash)
    : false;

  if (!passwordMatches) {
    return renderAuth(res, "login", {
      email,
      errors: ["Invalid email or password."],
      status: 401,
    });
  }

  await establishSession(req, user.email);
  return res.redirect("/my-appointments");
});

router.post("/logout", async (req, res) => {
  if (req.session) {
    await new Promise((resolve, reject) => {
      req.session.destroy((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  }
  res.clearCookie("connect.sid");
  return res.redirect("/");
});

module.exports = router;

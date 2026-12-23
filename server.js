const fs = require("node:fs");
const path = require("node:path");

const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

const express = require("express");
const session = require("express-session");

const app = express();
const port = process.env.PORT || 3000;
const sessionSecret = process.env.SESSION_SECRET;

if (!sessionSecret) {
  throw new Error("SESSION_SECRET must be set in .env or the environment.");
}

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, "public")));
app.use(
  session({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  })
);
app.use((req, res, next) => {
  res.locals.currentUser = req.session.user || null;
  next();
});
app.use(require("./routes/auth"));
app.use("/booking", require("./routes/booking"));
app.use("/booking-success", require("./routes/bookingSuccess")());
app.use("/my-appointments", require("./routes/myAppointments"));

app.get("/", (req, res) => {
  res.render("index", {
    clinicName: "Lakeside Medical Clinic",
    area: "JLT, Dubai",
    tagline: "Expert care, close to home",
    address: "Cluster X, JLT, Dubai",
    phone: "+971 4 555 0100",
  });
});

app.listen(port, () => {
  console.log(`Lakeside Medical Clinic is listening at http://localhost:${port}`);
});

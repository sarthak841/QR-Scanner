require("dotenv").config();

const path = require("path");
const express = require("express");
const { createClient } = require("@supabase/supabase-js");

const app = express();
const port = Number(process.env.PORT || 3001);
const studentsTable = process.env.STUDENTS_TABLE || "students";

validateEnvironment();

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  }
);

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (req, res) => {
  res.json({ ok: true });
});

app.post("/api/mark-present", async (req, res) => {
  try {
    const qrToken = extractQrToken(req.body.qrText);

    if (!qrToken) {
      return res.status(400).json({
        ok: false,
        message: "QR code does not contain a valid attendance token.",
      });
    }

    const { data: student, error: fetchError } = await supabase
      .from(studentsTable)
      .select("id, name, email, roll_number, qr_token, day, slot, room, is_present, present_marked_at")
      .eq("qr_token", qrToken)
      .maybeSingle();

    if (fetchError) {
      throw fetchError;
    }

    if (!student) {
      return res.status(404).json({
        ok: false,
        qrToken,
        message: "No candidate found for this QR token.",
      });
    }

    if (student.is_present) {
      return res.json({
        ok: true,
        alreadyPresent: true,
        student,
        message: "Candidate was already marked present.",
      });
    }

    const markedAt = new Date().toISOString();
    const { data: updatedStudent, error: updateError } = await supabase
      .from(studentsTable)
      .update({
        is_present: true,
        present_marked_at: markedAt,
      })
      .eq("id", student.id)
      .select("id, name, email, roll_number, qr_token, day, slot, room, is_present, present_marked_at")
      .single();

    if (updateError) {
      throw updateError;
    }

    return res.json({
      ok: true,
      alreadyPresent: false,
      student: updatedStudent,
      message: "Candidate marked present.",
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      ok: false,
      message: error.message || "Could not mark candidate present.",
    });
  }
});

function validateEnvironment() {
  const required = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
  const missing = required.filter((key) => !process.env[key]);

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }
}

function extractQrToken(qrText) {
  if (!qrText || typeof qrText !== "string") {
    return "";
  }

  const trimmed = qrText.trim();

  try {
    const parsedUrl = new URL(trimmed);
    const fromQuery = parsedUrl.searchParams.get("qr_token");
    if (fromQuery) {
      return fromQuery.trim();
    }
  } catch {
    // QR text may be a raw admission number or JSON payload.
  }

  try {
    const payload = JSON.parse(trimmed);
    if (payload.qr_token) {
      return String(payload.qr_token).trim();
    }
    if (payload.qrToken) {
      return String(payload.qrToken).trim();
    }
  } catch {
    // Plain text fallback below.
  }

  return trimmed;
}

if (!process.env.VERCEL) {
  app.listen(port, () => {
    console.log(`QR scanner app running at http://localhost:${port}`);
  });
}

module.exports = app;

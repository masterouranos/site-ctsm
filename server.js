import express from "express";
import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import axios from "axios";
import { google } from "googleapis";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(express.static("public"));
app.use(cookieParser());

// Google Sheets setup
const auth = new google.auth.GoogleAuth({
  credentials: {
    client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    private_key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, "\n"),
  },
  scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
});
const sheets = google.sheets({ version: "v4", auth });

const BASE_URL = process.env.BASE_URL.trim();

// ---------- Routes ----------

// Serve index.html
app.get("/", (req, res) => {
  res.sendFile("index.html", { root: "./public" });
});

// Login route - génère le lien Discord OAuth correctement
app.get("/login", (req, res) => {
  const redirect = encodeURIComponent(`${BASE_URL}/oauth/discord/callback`);
  const url = `https://discord.com/oauth2/authorize?client_id=1405541687081570415&response_type=code&redirect_uri=https%3A%2F%2Fsite-ctsm.onrender.com%2Foauth%2Fdiscord%2Fcallback&scope=identify`;
  res.redirect(url);
});

// Discord OAuth callback
app.get("/oauth/discord/callback", async (req, res) => {
  const code = req.query.code;
  if (!code) return res.send("No code provided");

  try {
    const redirect_uri = `${BASE_URL}/oauth/discord/callback`;

    const tokenRes = await axios.post(
      "https://discord.com/api/oauth2/token",
      new URLSearchParams({
        client_id: process.env.DISCORD_CLIENT_ID,
        client_secret: process.env.DISCORD_CLIENT_SECRET,
        grant_type: "authorization_code",
        code: code,
        redirect_uri: redirect_uri,
      }),
      { headers: { "Content-Type": "application/x-www-form-urlencoded" } }
    );

    const access_token = tokenRes.data.access_token;

    const userRes = await axios.get("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${access_token}` },
    });

    const discordId = userRes.data.id;

    const sheetRes = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEETS_ID,
      range: "Users!A2:D",
    });

    const rows = sheetRes.data.values || [];
    const userRow = rows.find((r) => r[0] === discordId && r[3] === "Active");

    if (!userRow) return res.send("Accès refusé : ID non trouvé ou inactif");

    const token = jwt.sign(
      { discordId: discordId, name: userRow[1], role: userRow[2] },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    res.cookie("ctsm_token", token, { httpOnly: true });
    res.redirect(process.env.NOTION_URL);
  } catch (err) {
    console.error(err.response?.data || err.message);
    res.send("Erreur lors de l'authentification Discord");
  }
});

// Start server
app.listen(process.env.PORT, () => {
  console.log(`Serveur CTSM lancé sur ${BASE_URL}`);
});

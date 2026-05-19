import jwt from 'jsonwebtoken';

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Missing token" });

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    // normalize id to number when present to avoid integer=text SQL errors
    if (payload && payload.id) {
      payload.id = Number.parseInt(payload.id, 10);
    }
    req.user = payload;
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

export function requireAdmin(req, res, next) {
  if ((req.user?.role || "").toLowerCase() !== "admin") {
    return res.status(403).json({ error: "Forbidden" });
  }
  next();
}

export function requireProvider(req, res, next) {
  if ((req.user?.role || "").toLowerCase() !== "provider") {
    return res.status(403).json({ error: "Provider access required" });
  }
  next();
}

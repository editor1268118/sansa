const departments = new Set([
  "Gastroenterology",
  "Hepatology",
  "Dermatology",
  "Trichology",
  "Cardiology",
  "Surgical Oncology",
  "Derma Laser",
]);
export function validateEnquiry(body) {
  const text = (key, max) =>
    typeof body[key] === "string" && body[key].trim().length <= max
      ? body[key].trim()
      : null;
  const name = text("name", 160),
    email = body.email == null ? "" : text("email", 254);
  if (
    !["appointment", "contact"].includes(body.type) ||
    typeof body.id !== "string" ||
    !/^[a-zA-Z0-9-]{16,80}$/.test(body.id)
  )
    return { error: "Invalid enquiry. Please reload the form." };
  if (body.website || body.consent !== true)
    return { error: "Please confirm your consent before sending." };
  if (
    !name ||
    email === null ||
    (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  )
    return { error: "Enter your name and a valid email address if supplied." };
  if (!departments.has(body.department))
    return { error: "Please select a department." };
  const details = { consentedAt: new Date().toISOString() };
  let mobile = "";
  if (body.type === "appointment") {
    mobile = text("mobile", 10);
    const preferredDate = text("preferredDate", 10);
    const date = preferredDate && new Date(preferredDate + "T00:00:00.000Z");
    const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    if (!mobile || !/^\d{10}$/.test(mobile))
      return { error: "Enter a 10-digit mobile number." };
    if (
      !preferredDate ||
      !/^\d{4}-\d{2}-\d{2}$/.test(preferredDate) ||
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== preferredDate ||
      preferredDate < today
    )
      return { error: "Choose a valid preferred date, today or later." };
    if (
      !["Male", "Female", "Others"].includes(body.gender) ||
      !["Morning", "Evening"].includes(body.preferredTime)
    )
      return { error: "Please select your gender and preferred time." };
    Object.assign(details, {
      gender: body.gender,
      preferredDate,
      preferredTime: body.preferredTime,
    });
  } else {
    const message = body.message == null ? "" : text("message", 2000);
    if (message === null)
      return { error: "Keep your message within 2,000 characters." };
    details.message = message;
  }
  return {
    lead: {
      id: body.id,
      type: body.type,
      name,
      mobile,
      email,
      department: body.department,
      outcome: "received",
      details,
    },
  };
}

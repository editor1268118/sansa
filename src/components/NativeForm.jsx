import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { appointmentDepartments, hospital } from "../data/site";
import { FiArrowUpRight } from "react-icons/fi";
import s from "../styles/site.module.scss";
import { track, newLeadId } from "../utils/analytics";
import { adminRequest } from "../utils/adminApi";

export default function NativeForm({ contact = false }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedDepartment = searchParams.get("department");
  const selectedDepartment = appointmentDepartments.some(
    ({ name }) => name === requestedDepartment,
  )
    ? requestedDepartment
    : "";
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const leadId = useRef(null);
  const locked = useRef(false);
  const started = useRef(false);
  useEffect(() => {
    const reset = () => {
      locked.current = false;
      setLoading(false);
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  const today = new Date();
  const minDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const field = (label, name, type = "text", props = {}) => (
    <label className={s.field}>
      <span>
        {label}
        {type === "email" ? " (optional)" : " *"}
      </span>
      <input name={name} type={type} required={type !== "email"} {...props} />
    </label>
  );
  return (
    <form
      className={s.formPanel}
      aria-label={contact ? "Hospital enquiry" : "Appointment request"}
      aria-busy={loading}
      onFocus={() => {
        if (!started.current) {
          started.current = true;
          track("form_start", contact ? "contact" : "appointment");
        }
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (locked.current) {
          return;
        }
        locked.current = true;
        setLoading(true);
        setError("");
        const form = e.currentTarget;
        const fields = new FormData(form);
        const type = contact ? "contact" : "appointment";
        const name = contact
          ? fields.get("name")
          : `${fields.get("First Name")} ${fields.get("Last Name")}`;
        leadId.current ||= newLeadId();
        track("form_submit", type);
        try {
          const response = await adminRequest("/enquiry", {
            method: "POST",
            signal: AbortSignal.timeout(20000),
            body: JSON.stringify({
              id: leadId.current,
              type,
              name,
              mobile: fields.get("Mobile") || "",
              email: fields.get(contact ? "email" : "Email") || "",
              department:
                fields.get(contact ? "department" : "Department") || "",
              message: fields.get("message") || "",
              gender: fields.get("Gender") || "",
              preferredDate: fields.get("Preferred Date") || "",
              preferredTime: fields.get("Preferred Time") || "",
              consent: fields.get("consent") === "on",
              website: fields.get("website") || "",
              path: window.location.pathname,
            }),
          });
          if (!response.received)
            throw new Error(
              "Your request was not confirmed. Please try again.",
            );
          navigate("/thank-you", { state: { submitted: true } });
        } catch (err) {
          setError(
            [400, 429].includes(err.status)
              ? err.message
              : `We could not confirm your request. Please try again or call ${hospital.phone}.`,
          );
        } finally {
          locked.current = false;
          setLoading(false);
        }
      }}
    >
      <span className={s.eyebrow}>
        {contact ? "We’re here to help" : "Plan your visit"}
      </span>
      <h2>{contact ? "Drop us a line" : "Request an appointment"}</h2>
      <p className={s.formIntro}>
        {contact
          ? "Send your question to our hospital team."
          : "Choose your preferred date and time. Our team will confirm availability."}
      </p>
      <div className={s.formGrid}>
        {contact ? (
          <>
            {field("Your name", "name", "text", { autoComplete: "name" })}
            {field("Email address", "email", "email", {
              autoComplete: "email",
            })}
          </>
        ) : (
          <>
            {field("First name", "First Name", "text", {
              autoComplete: "given-name",
            })}
            {field("Last name", "Last Name", "text", {
              autoComplete: "family-name",
            })}
            {field("Mobile number", "Mobile", "tel", {
              autoComplete: "tel",
              pattern: "[0-9]{10}",
              inputMode: "numeric",
              maxLength: 10,
              title: "Enter a 10-digit mobile number",
            })}
            {field("Email address", "Email", "email", {
              autoComplete: "email",
            })}
            <label className={s.field}>
              <span>Gender *</span>
              <select name="Gender" required defaultValue="">
                <option value="" disabled>
                  Select gender
                </option>
                <option>Male</option>
                <option>Female</option>
                <option>Others</option>
              </select>
            </label>
          </>
        )}
        <label className={s.field}>
          <span>Department *</span>
          <select
            name={contact ? "department" : "Department"}
            required
            defaultValue={selectedDepartment}
          >
            <option value="" disabled>
              Select department
            </option>
            {appointmentDepartments.map(({ name }) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        {contact ? (
          <label className={`${s.field} ${s.formWide}`}>
            <span>Your message</span>
            <textarea
              name="message"
              maxLength={2000}
              rows={5}
              placeholder="How can our team help? Please avoid sharing sensitive medical information here."
            />
          </label>
        ) : (
          <>
            {field("Preferred date", "Preferred Date", "date", {
              min: minDate,
            })}
            <label className={s.field}>
              <span>Preferred time *</span>
              <select name="Preferred Time" required defaultValue="">
                <option value="" disabled>
                  Select time
                </option>
                <option>Morning</option>
                <option>Evening</option>
              </select>
            </label>
          </>
        )}
      </div>
      <label className={s.consent}>
        <input name="consent" type="checkbox" required />
        <span>
          I agree to be contacted about this request and have read the{" "}
          <Link to="/privacy-policy">privacy policy</Link>.
        </span>
      </label>
      {error && (
        <p className={s.formStatus} role="alert">
          {error}
        </p>
      )}
      <label className={s.honeypot} aria-hidden="true">
        Leave this field empty
        <input name="website" tabIndex={-1} autoComplete="off" />
      </label>
      <button className={s.button} type="submit" disabled={loading}>
        {loading
          ? "Sending your request…"
          : contact
            ? "Send enquiry"
            : "Request appointment"}
        <FiArrowUpRight />
      </button>
      {loading && (
        <p role="status" className={s.formHint}>
          Saving your request. Please wait for confirmation.
        </p>
      )}
      <p className={s.formHint}>
        {contact
          ? "For urgent appointment enquiries, please call our team."
          : "Your preferred slot is subject to confirmation by the hospital."}
      </p>
    </form>
  );
}
NativeForm.propTypes = { contact: PropTypes.bool };

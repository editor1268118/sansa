import policy from "../../data/privacy.json";
import { PageHero } from "../../components/UI";
import s from "../../styles/site.module.scss";
export default function PrivacyPolicy() {
  return (
    <>
      <PageHero
        eyebrow="Privacy policy"
        title="Your privacy matters."
        intro="How SANSA Hospital collects, uses and protects your information."
      />
      <section className={s.section}>
        <div className={s.container}>
          <article className={s.legal}>
            <h2>Website statistics and enquiry follow-up</h2>
            <p>
              We use first-party browser identifiers to estimate visitors and
              visits, and record page paths, referring website domains, device
              categories, phone-link clicks and form activity. We do not include
              form contents in traffic events. This first-party traffic tracking
              respects your browser&apos;s Do Not Track setting. Browser
              identifiers can be removed by clearing this site&apos;s storage.
            </p>
            <p>
              When you submit an enquiry, our restricted administration
              dashboard stores your name, contact details, selected department
              and submission status to help our staff follow up. The dashboard
              stores contact messages and preferred appointment details to help
              staff respond. Dashboard statistics and enquiry records are
              retained for up to 180 days. Existing email and form providers may
              retain their own records as described below.
            </p>
            {policy.map((block, i) =>
              block.type === "h2" ? (
                <h2 key={i}>{block.text}</h2>
              ) : (
                <p key={i}>{block.text}</p>
              ),
            )}
          </article>
        </div>
      </section>
    </>
  );
}

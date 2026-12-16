import { Link } from "react-router-dom";
import MarketingHead from "../components/marketing/MarketingHead";
import Callout from "../components/ui/Callout";
import LinkButton from "../components/ui/LinkButton";

const SUPPORT_EMAIL = "hello@actorslines.app";

export default function SupportPage() {
  return (
    <div className="al-mkt">
      <MarketingHead title="Support" />

      <section className="al-mkt-group" aria-labelledby="al-support-guides">
        <h2 id="al-support-guides">Guides and FAQs</h2>
        <p>Most questions are answered in our help articles, with no account needed.</p>
        <div className="al-mkt-actions">
          <LinkButton to="/kb" variant="primary">Read the Knowledge Base</LinkButton>
          <LinkButton to="/requests/new?kind=support" variant="primary">Report a problem</LinkButton>
          <LinkButton to="/requests/new?kind=enhancement" variant="primary">Suggest a feature</LinkButton>
        </div>
        <p className="mt-3 text-sm">
          <Link to="/faq">FAQs</Link> ·{" "}
          <Link to="/board">Enhancement board</Link> ·{" "}
          <Link to="/requests">My requests</Link>
        </p>
      </section>

      <section className="al-mkt-group" aria-label="Sign in">
        <Callout tone="note">
          Accounts are by invitation. <Link to="/login">Sign in</Link> to report a problem, suggest a
          feature, or follow your requests.
        </Callout>
      </section>

      <section className="al-mkt-group" aria-labelledby="al-support-account">
        <h2 id="al-support-account">Your account and data</h2>
        <ul className="al-mkt-list">
          <li>Reset password: use &quot;Forgot password&quot; on the sign-in page.</li>
          <li>
            <Link to="/delete-account">Delete your account</Link>: available on your Profile page.
          </li>
          <li>
            Privacy: see our <Link to="/privacy">privacy policy</Link>.
          </li>
        </ul>
      </section>

      <section className="al-mkt-group" aria-labelledby="al-support-email">
        <h2 id="al-support-email">Email us</h2>
        <p>
          <a href={"mailto:" + SUPPORT_EMAIL}>{SUPPORT_EMAIL}</a>
        </p>
      </section>
    </div>
  );
}

import { NOT_CONFIGURED, formsConfigured } from '../lib/leads';
import { site } from '../config/site';
import { Icon } from './Icon';

/** Shown on every form: a configuration warning while the Google Sheets URL is missing, and the privacy notice. */
export function FormNotice({ id, purpose }: { id: string; purpose: string }) {
  return (
    <div id={id} className="form-notices">
      {!formsConfigured && (
        <div className="notice notice-warn" role="note" data-testid="form-config-warning">
          <Icon name="triangle-alert" />
          <span>
            <strong>Configuration warning</strong>
            {NOT_CONFIGURED}
          </span>
        </div>
      )}
      <div className="notice" role="note">
        <Icon name="lock" />
        <span>
          <strong>Privacy notice</strong>
          {formsConfigured ? 'Your details are saved' : 'Once connected, your details will be saved'} in a private Google Sheet that only authorised people at {site.name} can open. They are used only to {purpose}, and you can ask us to
          delete them. Never send passwords, OTPs or payment details. <a className="text-link" href={`${site.base}privacy.html`}>Privacy Policy</a>
        </span>
      </div>
    </div>
  );
}

import { NOT_CONFIGURED, formsConfigured } from '../lib/leads';
import { Icon } from './Icon';

/** Shown on a form only while the Google Sheets URL is missing. How form details are used is covered by the consent checkbox and its Privacy Policy link. */
export function FormNotice() {
  if (formsConfigured) return null;
  return (
    <div className="form-notices">
      <div className="notice notice-warn" role="note" data-testid="form-config-warning">
        <Icon name="triangle-alert" />
        <span>
          <strong>Configuration warning</strong>
          {NOT_CONFIGURED}
        </span>
      </div>
    </div>
  );
}

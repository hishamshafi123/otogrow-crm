import { Link, useSearchParams } from 'react-router-dom';
import { Trans, useLingui } from '@lingui/react/macro';
import { type ClientSetupReceipt as ClientSetupReceiptData } from '@/delivery/onboarding/client-setup.types';
import { taskPageDestination } from '@/delivery/tasks/task-navigation';
import { deliveryTaskSelection } from '@/delivery/delivery-task-navigation';
import { useWorkflowAccess } from '@/delivery/workflows/useWorkflowAccess';
import {
  StyledDeliveryCard,
  StyledDeliveryRow,
  StyledDeliveryStack,
} from '@/delivery/deliveryStyles';

type ClientSetupReceiptProps = {
  receipt: ClientSetupReceiptData;
  companyId?: string | null;
  companyName?: string | null;
};

export const ClientSetupReceipt = ({
  receipt,
  companyId,
  companyName,
}: ClientSetupReceiptProps) => {
  const [params] = useSearchParams();
  const { t } = useLingui();
  const permission = useWorkflowAccess();
  const resolvedCompanyId =
    companyId ?? receipt.companyId ?? params.get('setupCompany');
  const showInvoiceSetup = Boolean(
    resolvedCompanyId && permission.canManageFinance,
  );
  const financeCurrencyParam = params.get('financeCurrency');
  const buildInvoiceSetupLink = (mode: 'recurring' | 'one_off') =>
    taskPageDestination(params, {
      ...deliveryTaskSelection(null),
      view: 'clients',
      clientView: 'workspace',
      clientCompany: resolvedCompanyId,
      clientProject: receipt.projectId ?? null,
      clientSection: 'overview',
      clientInvoiceMode: mode,
      ...(financeCurrencyParam
        ? { financeCurrency: financeCurrencyParam }
        : {}),
    });
  return (
    <StyledDeliveryCard aria-label={t`Saved client setup`}>
      <StyledDeliveryStack>
        <h2>
          <Trans>Client work setup saved</Trans>
        </h2>
        <p role="status">
          {receipt.replayed ? (
            <Trans>
              The earlier request was found. These are its original saved
              project, service plan and task identities.
            </Trans>
          ) : (
            <Trans>
              The reviewed project, service plan and optional first task were
              saved together.
            </Trans>
          )}
        </p>
        <p>
          {receipt.reusedProject ? (
            <Trans>Existing project reused unchanged.</Trans>
          ) : (
            <Trans>New project saved.</Trans>
          )}{' '}
          {receipt.reusedEngagement ? (
            <Trans>Existing service plan reused unchanged.</Trans>
          ) : (
            <Trans>New service plan saved.</Trans>
          )}
        </p>
        <p>
          <Trans>
            Client onboarding, commitment quantities, invoicing and delivery
            remain separate next steps. No portal link, invitation or message
            was sent.
          </Trans>
        </p>
        {showInvoiceSetup && resolvedCompanyId && (
          <StyledDeliveryStack>
            <strong>
              {companyName
                ? t`Set up invoicing for ${companyName}`
                : t`Set up client invoicing`}
            </strong>
            <small>
              <Trans>
                Choose whether this client is billed on a recurring monthly
                schedule or with a one-off normal invoice. Invoices appear in
                Finance, where payments are collected.
              </Trans>
            </small>
            <StyledDeliveryRow>
              <Link data-primary="true" to={buildInvoiceSetupLink('recurring')}>
                <Trans>+ Create Recurring Invoice</Trans>
              </Link>
              <Link to={buildInvoiceSetupLink('one_off')}>
                <Trans>+ Create One-off Invoice</Trans>
              </Link>
            </StyledDeliveryRow>
          </StyledDeliveryStack>
        )}
        <StyledDeliveryRow>
          <Link
            to={taskPageDestination(params, {
              ...deliveryTaskSelection(null),
              view: 'clients',
              clientView: 'agreements',
              clientEngagement: receipt.engagementId,
            })}
          >
            <Trans>Open saved service plan and onboarding</Trans>
          </Link>
          <Link
            to={taskPageDestination(params, {
              ...deliveryTaskSelection(null),
              view: 'team',
            })}
          >
            <Trans>Review project team</Trans>
          </Link>
          {receipt.taskId && (
            <Link
              to={taskPageDestination(params, {
                ...deliveryTaskSelection(receipt.taskId),
                view: 'planner',
              })}
            >
              <Trans>Open the saved first task</Trans>
            </Link>
          )}
        </StyledDeliveryRow>
        {!receipt.taskId && (
          <p>
            <Trans>
              No first task was requested. You can create work after the project
              has an eligible assignee and delivery reviewer.
            </Trans>
          </p>
        )}
        <details>
          <summary>
            <Trans>Saved setup receipt</Trans>
          </summary>
          <p>{receipt.requestId}</p>
          <small>{receipt.createdAt} UTC</small>
        </details>
      </StyledDeliveryStack>
    </StyledDeliveryCard>
  );
};

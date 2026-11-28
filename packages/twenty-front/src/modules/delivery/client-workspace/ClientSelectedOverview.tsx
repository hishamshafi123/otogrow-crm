import { Link } from 'react-router-dom';
import { Trans, useLingui } from '@lingui/react/macro';
import {
  type ClientHubItem,
  type ClientRosterUpdateInput,
} from '@/delivery/client-workspace/client-hub.types';
import {
  formatBillingMode,
  formatCurrencyTotals,
  formatDueLabel,
  formatFeeCadenceShort,
  formatMoneyMinor,
  formatTaskStatus,
} from '@/delivery/client-workspace/client-hub-format';
import { ClientBillingSection } from '@/delivery/client-workspace/ClientBillingSection';
import {
  StyledClientKpiCard,
  StyledClientKpiGrid,
  StyledClientTag,
  StyledClientTagRow,
  StyledDueWorkItem,
  StyledDueWorkList,
} from '@/delivery/client-workspace/client-workspace.styles';
import {
  StyledDeliveryCard,
  StyledDeliveryRow,
  StyledDeliveryStack,
} from '@/delivery/deliveryStyles';
import { formatFinanceAmountMicros } from '@/delivery/finance/finance-money';
import {
  FINANCE_V2_FALLBACK_FX_RATES,
  convertAedMicrosToDisplay,
  convertAmountToDisplayMicros,
  isFinanceV2Currency,
  sumAmountsToDisplayMicros,
  sumMinorTotalsToDisplayMicros,
} from '@/delivery/finance/v2/finance-v2-currency';
import { type FinanceV2Currency } from '@/delivery/finance/v2/finance-v2.types';

type ClientSelectedOverviewProps = {
  companyId: string;
  companyName: string;
  hubClient: ClientHubItem | null;
  today?: string;
  displayCurrency?: FinanceV2Currency;
  exchangeRates?: Record<string, string>;
  onChangeDisplayCurrency?: (currency: FinanceV2Currency) => void;
  initialInvoiceMode?: 'one_off' | 'recurring' | null;
  onConsumeInvoiceMode?: () => void;
  updatingRoster: boolean;
  rosterError?: string | null;
  onUpdateRoster: (input: ClientRosterUpdateInput) => Promise<boolean>;
  onRefreshHub: () => Promise<unknown>;
};

export const ClientSelectedOverview = ({
  companyId,
  companyName,
  hubClient,
  today,
  displayCurrency = 'AED',
  exchangeRates = FINANCE_V2_FALLBACK_FX_RATES,
  onChangeDisplayCurrency,
  initialInvoiceMode = null,
  onConsumeInvoiceMode,
  updatingRoster,
  rosterError,
  onUpdateRoster,
  onRefreshHub,
}: ClientSelectedOverviewProps) => {
  const { t } = useLingui();

  if (!hubClient) {
    return (
      <StyledDeliveryCard>
        <StyledDeliveryStack>
          <h3>
            <Trans>Client summary</Trans>
          </h3>
          <p>
            <Trans>
              Add this business to your Clients list above to track its due
              deliverables, agreed fee, invoices, and client portal in one
              place.
            </Trans>
          </p>
        </StyledDeliveryStack>
      </StyledDeliveryCard>
    );
  }

  const resolvedToday =
    today ??
    new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  const currentMonth = resolvedToday.slice(0, 7);

  const openReceivablesText = hubClient.finance
    ? formatCurrencyTotals(hubClient.finance.openReceivablesByCurrency)
    : '';
  const collectedText = hubClient.finance
    ? formatCurrencyTotals(hubClient.finance.collectedByCurrency)
    : '';
  const collectedHasOtherCurrency = Boolean(
    hubClient.finance?.collectedByCurrency.some(
      (entry) => entry.currency !== displayCurrency,
    ),
  );
  const openHasOtherCurrency = Boolean(
    hubClient.finance?.openReceivablesByCurrency.some(
      (entry) => entry.currency !== displayCurrency,
    ),
  );
  const collectedDisplayText =
    hubClient.finance && hubClient.finance.collectedByCurrency.length > 0
      ? formatFinanceAmountMicros(
          hubClient.finance.collectedAedMicros !== undefined
            ? convertAedMicrosToDisplay(
                hubClient.finance.collectedAedMicros,
                displayCurrency,
                exchangeRates,
              )
            : sumMinorTotalsToDisplayMicros(
                hubClient.finance.collectedByCurrency,
                displayCurrency,
                exchangeRates,
              ),
          displayCurrency,
        )
      : '';
  const openReceivablesDisplayText =
    hubClient.finance && hubClient.finance.openReceivablesByCurrency.length > 0
      ? formatFinanceAmountMicros(
          sumMinorTotalsToDisplayMicros(
            hubClient.finance.openReceivablesByCurrency,
            displayCurrency,
            exchangeRates,
          ),
          displayCurrency,
        )
      : '';
  const activeRecurringSchedules = (
    hubClient.finance?.recurringSchedules ?? []
  ).filter(
    (schedule) =>
      schedule.status === 'ACTIVE' &&
      schedule.startMonth <= currentMonth &&
      (!schedule.endMonth || schedule.endMonth >= currentMonth),
  );
  const activeRecurringDisplayText =
    activeRecurringSchedules.length > 0
      ? formatFinanceAmountMicros(
          sumAmountsToDisplayMicros(
            activeRecurringSchedules.map((schedule) => ({
              amountMicros: schedule.totalMicros,
              currency: schedule.currency,
            })),
            displayCurrency,
            exchangeRates,
          ),
          displayCurrency,
        )
      : '';
  const feeText = hubClient.finance?.fee
    ? `${formatMoneyMinor(
        hubClient.finance.fee.amount,
        hubClient.finance.fee.currency,
      )}${formatFeeCadenceShort(hubClient.finance.fee.cadence)}`
    : '';
  const feeDisplayText = hubClient.finance?.fee
    ? `${formatFinanceAmountMicros(
        convertAmountToDisplayMicros(
          BigInt(Math.round(hubClient.finance.fee.amount)) * 10_000n,
          isFinanceV2Currency(hubClient.finance.fee.currency)
            ? hubClient.finance.fee.currency
            : 'AED',
          displayCurrency,
          exchangeRates,
        ),
        displayCurrency,
      )}${formatFeeCadenceShort(hubClient.finance.fee.cadence)}`
    : '';

  const signals: {
    key: string;
    tone: 'danger' | 'warning' | 'cyan';
    text: string;
  }[] = [];
  if (hubClient.tasksSummary.overdueCount > 0) {
    signals.push({
      key: 'overdue',
      tone: 'danger',
      text: t`${hubClient.tasksSummary.overdueCount} overdue tasks need immediate attention.`,
    });
  }
  if (hubClient.tasksSummary.blockedCount > 0) {
    signals.push({
      key: 'blocked',
      tone: 'danger',
      text: t`${hubClient.tasksSummary.blockedCount} tasks are currently blocked.`,
    });
  }
  if (hubClient.tasksSummary.changesRequestedCount > 0) {
    signals.push({
      key: 'changes',
      tone: 'warning',
      text: t`${hubClient.tasksSummary.changesRequestedCount} tasks have changes requested.`,
    });
  }
  if (hubClient.tasksSummary.inReviewCount > 0) {
    signals.push({
      key: 'review',
      tone: 'warning',
      text: t`${hubClient.tasksSummary.inReviewCount} tasks are waiting in review.`,
    });
  }
  if (hubClient.portal.pendingSubmissionsCount > 0) {
    signals.push({
      key: 'onboarding',
      tone: 'cyan',
      text: t`${hubClient.portal.pendingSubmissionsCount} client onboarding responses are awaiting review.`,
    });
  }
  if ((hubClient.finance?.overdueReceivablesCount ?? 0) > 0) {
    signals.push({
      key: 'receivables',
      tone: 'danger',
      text: t`${hubClient.finance?.overdueReceivablesCount} client invoices are past due.`,
    });
  }
  if (hubClient.projects.length === 0) {
    signals.push({
      key: 'no-project',
      tone: 'cyan',
      text: t`No delivery project exists yet for this client.`,
    });
  } else if (hubClient.servicePlans.length === 0) {
    signals.push({
      key: 'no-plan',
      tone: 'cyan',
      text: t`No service plan is configured yet for this client’s projects.`,
    });
  }

  return (
    <StyledDeliveryStack>
      <StyledClientKpiGrid aria-label={t`Selected client metrics`}>
        <StyledClientKpiCard
          data-tone={
            hubClient.tasksSummary.overdueCount > 0 ? 'danger' : undefined
          }
        >
          <span>
            <Trans>Open work</Trans>
          </span>
          <strong>{hubClient.tasksSummary.openCount}</strong>
          <small>
            {hubClient.tasksSummary.overdueCount > 0
              ? t`${hubClient.tasksSummary.overdueCount} overdue · ${hubClient.tasksSummary.dueSoonCount} due soon`
              : t`${hubClient.tasksSummary.completedCount} completed`}
          </small>
        </StyledClientKpiCard>

        <StyledClientKpiCard>
          <span>
            <Trans>Projects &amp; plans</Trans>
          </span>
          <strong>{hubClient.projects.length}</strong>
          <small>
            {hubClient.servicePlans.length === 1
              ? t`1 service plan`
              : t`${hubClient.servicePlans.length} service plans`}
          </small>
        </StyledClientKpiCard>

        <StyledClientKpiCard>
          <span>
            <Trans>Client portal</Trans>
          </span>
          <strong>{hubClient.portal.activeLinksCount}</strong>
          <small>
            {hubClient.portal.pendingClientReviewsCount > 0
              ? t`${hubClient.portal.pendingClientReviewsCount} shared items awaiting approval`
              : t`Active portal links`}
          </small>
        </StyledClientKpiCard>

        {hubClient.finance && (
          <StyledClientKpiCard
            data-tone={
              hubClient.finance.overdueReceivablesCount > 0
                ? 'danger'
                : undefined
            }
          >
            <span>{t`Billing & collected (${displayCurrency})`}</span>
            <strong>
              {collectedDisplayText ||
                openReceivablesDisplayText ||
                activeRecurringDisplayText ||
                feeDisplayText ||
                '—'}
            </strong>
            <small>
              {openReceivablesDisplayText
                ? t`Open invoices: ${openReceivablesDisplayText}${openHasOtherCurrency && openReceivablesText ? ` (${openReceivablesText})` : ''}`
                : collectedDisplayText
                  ? activeRecurringDisplayText
                    ? t`Collected · Recurring ${activeRecurringDisplayText}/mo`
                    : feeText
                      ? t`Total collected · Fee ${feeText}`
                      : collectedHasOtherCurrency && collectedText
                        ? t`Total collected (${collectedText})`
                        : t`Total collected`
                  : activeRecurringDisplayText
                    ? t`Active recurring schedule (${activeRecurringDisplayText}/mo)`
                    : feeText
                      ? t`Agreed fee (${feeText}) · Create invoice below`
                      : t`Create a one-off or recurring invoice below`}
            </small>
          </StyledClientKpiCard>
        )}
      </StyledClientKpiGrid>

      {(hubClient.services.length > 0 || hubClient.billingModes.length > 0) && (
        <StyledClientTagRow>
          {hubClient.billingModes.map((mode) => (
            <StyledClientTag key={mode} data-tone="iris">
              {formatBillingMode(mode)}
            </StyledClientTag>
          ))}
          {hubClient.services.map((service) => (
            <StyledClientTag key={service}>{service}</StyledClientTag>
          ))}
        </StyledClientTagRow>
      )}

      {signals.length > 0 && (
        <StyledDeliveryCard>
          <StyledDeliveryStack>
            <h3>
              <Trans>Attention needed</Trans>
            </h3>
            <StyledClientTagRow>
              {signals.map((signal) => (
                <StyledClientTag key={signal.key} data-tone={signal.tone}>
                  {signal.text}
                </StyledClientTag>
              ))}
            </StyledClientTagRow>
          </StyledDeliveryStack>
        </StyledDeliveryCard>
      )}

      {hubClient.finance && (
        <ClientBillingSection
          key={companyId}
          companyId={companyId}
          companyName={companyName}
          hubClient={hubClient}
          today={resolvedToday}
          displayCurrency={displayCurrency}
          exchangeRates={exchangeRates}
          onChangeDisplayCurrency={onChangeDisplayCurrency}
          initialInvoiceMode={initialInvoiceMode}
          onConsumeInvoiceMode={onConsumeInvoiceMode}
          updatingRoster={updatingRoster}
          rosterError={rosterError}
          onUpdateRoster={onUpdateRoster}
          onRefreshHub={onRefreshHub}
        />
      )}

      <StyledDeliveryCard>
        <StyledDeliveryStack>
          <StyledDeliveryRow>
            <h3>
              <Trans>Due work &amp; upcoming deliverables</Trans>
            </h3>
            {hubClient.projects.length > 0 && (
              <Link
                to={`/delivery?view=planner&plannerView=tasks&project=${hubClient.projects[0].id}&clientCompany=${companyId}&clientProject=${hubClient.projects[0].id}`}
              >
                <Trans>Open all tasks →</Trans>
              </Link>
            )}
          </StyledDeliveryRow>

          {hubClient.dueTasks.length > 0 ? (
            <StyledDueWorkList>
              {hubClient.dueTasks.map((task) => (
                <StyledDueWorkItem
                  key={task.id}
                  data-overdue={task.isOverdue}
                  data-due-soon={task.isDueSoon}
                >
                  <div style={{ minWidth: 0 }}>
                    <Link
                      to={`/delivery?view=planner&plannerView=tasks&project=${task.projectId}&task=${task.id}&clientCompany=${companyId}&clientProject=${task.projectId}`}
                    >
                      {task.title}
                    </Link>
                    <div>
                      <small>
                        {task.projectName} · {formatTaskStatus(task.status)}
                        {task.assigneeName ? ` · ${task.assigneeName}` : ''}
                      </small>
                    </div>
                  </div>
                  <StyledClientTag
                    data-tone={
                      task.isOverdue
                        ? 'danger'
                        : task.isDueSoon
                          ? 'warning'
                          : undefined
                    }
                  >
                    {task.isOverdue
                      ? t`Overdue · ${formatDueLabel(task.dueAt)}`
                      : formatDueLabel(task.dueAt)}
                  </StyledClientTag>
                </StyledDueWorkItem>
              ))}
            </StyledDueWorkList>
          ) : (
            <p>
              <Trans>No open tasks scheduled for this client right now.</Trans>
            </p>
          )}
        </StyledDeliveryStack>
      </StyledDeliveryCard>
    </StyledDeliveryStack>
  );
};

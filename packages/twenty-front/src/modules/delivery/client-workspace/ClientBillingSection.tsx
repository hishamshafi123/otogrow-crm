import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@apollo/client/react';
import { Trans, useLingui } from '@lingui/react/macro';
import {
  CLIENT_FEE_CADENCES,
  DELIVERY_CURRENCIES,
  type ClientFeeCadence,
  type ClientHubItem,
  type ClientRosterUpdateInput,
  type DeliveryCurrency,
} from '@/delivery/client-workspace/client-hub.types';
import {
  formatCurrencyTotals,
  formatFeeCadenceLabel,
  formatFeeCadenceShort,
  formatIsoDateShort,
  formatMoneyMinor,
} from '@/delivery/client-workspace/client-hub-format';
import {
  StyledBillingFormGrid,
  StyledClientSubtleButton,
  StyledClientTag,
  StyledFeeBanner,
  StyledLedgerList,
  StyledLedgerRow,
  StyledMrrProgressFill,
  StyledMrrProgressTrack,
} from '@/delivery/client-workspace/client-workspace.styles';
import {
  StyledDeliveryButton,
  StyledDeliveryCard,
  StyledDeliveryRow,
  StyledDeliveryStack,
} from '@/delivery/deliveryStyles';
import {
  formatFinanceAmountMicros,
  parseFinanceAmountMicros,
} from '@/delivery/finance/finance-money';
import { CHANGE_DELIVERY_FINANCE_V2 } from '@/delivery/finance/v2/finance-v2.graphql';
import {
  FINANCE_V2_FALLBACK_FX_RATES,
  addDaysIso,
  buildExchangeRateNote,
  convertAedMicrosToDisplay,
  convertAmountToDisplayMicros,
  createFinanceV2RequestId,
  isFinanceV2AmountMicrosWithinLimit,
  isFinanceV2Currency,
  isValidIsoDate,
  isValidYearMonth,
  sumAmountsToDisplayMicros,
  sumMinorTotalsToDisplayMicros,
} from '@/delivery/finance/v2/finance-v2-currency';
import {
  FINANCE_V2_CURRENCIES,
  type FinanceV2Currency,
} from '@/delivery/finance/v2/finance-v2.types';

const resolveLocalTodayIso = () =>
  new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

const parseMajorToMinor = (raw: string): number | null => {
  const micros = parseFinanceAmountMicros(raw.replaceAll(',', '').trim());
  if (!micros || BigInt(micros) <= 0n) return null;
  return Number((BigInt(micros) + 5_000n) / 10_000n);
};

const parseMoneyMicros = (raw: string): string | null =>
  parseFinanceAmountMicros(raw.replaceAll(',', '').trim());

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type InvoiceCreationMode = 'one_off' | 'recurring';

type ClientBillingSectionProps = {
  companyId: string;
  companyName: string;
  hubClient: ClientHubItem;
  today?: string;
  displayCurrency?: FinanceV2Currency;
  exchangeRates?: Record<string, string>;
  onChangeDisplayCurrency?: (currency: FinanceV2Currency) => void;
  initialInvoiceMode?: InvoiceCreationMode | null;
  onConsumeInvoiceMode?: () => void;
  updatingRoster: boolean;
  rosterError?: string | null;
  onUpdateRoster: (input: ClientRosterUpdateInput) => Promise<boolean>;
  onRefreshHub: () => Promise<unknown>;
};

export const ClientBillingSection = ({
  companyId,
  companyName,
  hubClient,
  today: todayProp,
  displayCurrency = 'AED',
  exchangeRates = FINANCE_V2_FALLBACK_FX_RATES,
  onChangeDisplayCurrency,
  initialInvoiceMode = null,
  onConsumeInvoiceMode,
  updatingRoster,
  rosterError,
  onUpdateRoster,
  onRefreshHub,
}: ClientBillingSectionProps) => {
  const { t } = useLingui();
  const finance = hubClient.finance;
  const resolvedToday =
    todayProp && isValidIsoDate(todayProp) ? todayProp : resolveLocalTodayIso();
  const currentMonth = resolvedToday.slice(0, 7);
  const [mutateFinanceV2] = useMutation<{
    changeDeliveryFinanceV2: Record<string, unknown>;
  }>(CHANGE_DELIVERY_FINANCE_V2);

  // Agreed fee editor state
  const [editingFee, setEditingFee] = useState(false);
  const [feeCurrency, setFeeCurrency] = useState<DeliveryCurrency>(
    finance?.fee?.currency ?? 'AED',
  );
  const [feeAmount, setFeeAmount] = useState(
    finance?.fee ? String(finance.fee.amount / 100) : '',
  );
  const [feeCadence, setFeeCadence] = useState<ClientFeeCadence>(
    finance?.fee?.cadence ?? 'MONTHLY',
  );
  const [feeNotes, setFeeNotes] = useState(finance?.fee?.notes ?? '');
  const [syncFeeToRecurring, setSyncFeeToRecurring] = useState(false);
  const [feeError, setFeeError] = useState<string | null>(null);

  // Create invoice (One-off or Recurring) form state — collection is handled in Finance only
  const defaultTitleForMode = (mode: InvoiceCreationMode) =>
    mode === 'recurring'
      ? t`${companyName} monthly retainer`
      : t`${companyName} services`;

  const [creatingInvoice, setCreatingInvoice] = useState(
    Boolean(initialInvoiceMode),
  );
  const [invoiceMode, setInvoiceMode] = useState<InvoiceCreationMode>(
    initialInvoiceMode ??
      (finance?.fee?.cadence === 'MONTHLY' ? 'recurring' : 'one_off'),
  );
  const [appliedInitialMode, setAppliedInitialMode] =
    useState<InvoiceCreationMode | null>(initialInvoiceMode);
  const [invoiceTitle, setInvoiceTitle] = useState(() =>
    defaultTitleForMode(
      initialInvoiceMode ??
        (finance?.fee?.cadence === 'MONTHLY' ? 'recurring' : 'one_off'),
    ),
  );
  const [invoiceCurrency, setInvoiceCurrency] = useState<FinanceV2Currency>(
    finance?.fee?.currency && isFinanceV2Currency(finance.fee.currency)
      ? finance.fee.currency
      : 'AED',
  );
  const [invoiceAmount, setInvoiceAmount] = useState(
    finance?.fee ? String(finance.fee.amount / 100) : '',
  );
  const [invoiceEmail, setInvoiceEmail] = useState('');
  const [invoiceIssueDate, setInvoiceIssueDate] = useState(resolvedToday);
  const [invoiceDueDate, setInvoiceDueDate] = useState(() =>
    addDaysIso(resolvedToday, 14),
  );
  const [scheduleStartMonth, setScheduleStartMonth] = useState(currentMonth);
  const [scheduleEndMonth, setScheduleEndMonth] = useState('');
  const [scheduleBillingDay, setScheduleBillingDay] = useState('1');
  const [scheduleDueDay, setScheduleDueDay] = useState('17');
  const [invoiceProjectId, setInvoiceProjectId] = useState<string>(
    hubClient.projects.length === 1 ? hubClient.projects[0].id : '',
  );
  const [invoiceNotes, setInvoiceNotes] = useState('');
  const [invoiceRequestId, setInvoiceRequestId] = useState(
    createFinanceV2RequestId,
  );
  const [invoiceSaving, setInvoiceSaving] = useState(false);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [showAllEntries, setShowAllEntries] = useState(false);

  // Apply URL-triggered invoice creation mode changes without useEffect.
  if (initialInvoiceMode !== appliedInitialMode) {
    setAppliedInitialMode(initialInvoiceMode);
    if (initialInvoiceMode) {
      setInvoiceMode(initialInvoiceMode);
      setInvoiceTitle(defaultTitleForMode(initialInvoiceMode));
      setInvoiceCurrency(
        finance?.fee?.currency && isFinanceV2Currency(finance.fee.currency)
          ? finance.fee.currency
          : 'AED',
      );
      setInvoiceAmount(finance?.fee ? String(finance.fee.amount / 100) : '');
      setInvoiceIssueDate(resolvedToday);
      setInvoiceDueDate(addDaysIso(resolvedToday, 14));
      setScheduleStartMonth(currentMonth);
      setScheduleEndMonth('');
      setScheduleBillingDay('1');
      setScheduleDueDay('17');
      setInvoiceProjectId(
        hubClient.projects.length === 1 ? hubClient.projects[0].id : '',
      );
      setInvoiceNotes('');
      setInvoiceError(null);
      setInvoiceRequestId(createFinanceV2RequestId());
      setCreatingInvoice(true);
    }
  }

  if (!finance) return null;

  const recurringSchedules = finance.recurringSchedules ?? [];
  const activeRecurringSchedules = recurringSchedules.filter(
    (schedule) =>
      schedule.status === 'ACTIVE' &&
      schedule.startMonth <= currentMonth &&
      (!schedule.endMonth || schedule.endMonth >= currentMonth),
  );

  const formatDisplayFromAed = (aedMicros: string | bigint) =>
    formatFinanceAmountMicros(
      convertAedMicrosToDisplay(aedMicros, displayCurrency, exchangeRates),
      displayCurrency,
    );

  const formatDisplayFromNative = (
    amountMicros: string | bigint,
    fromCurrency: string,
  ) =>
    formatFinanceAmountMicros(
      convertAmountToDisplayMicros(
        amountMicros,
        isFinanceV2Currency(fromCurrency) ? fromCurrency : 'AED',
        displayCurrency,
        exchangeRates,
      ),
      displayCurrency,
    );

  const openReceivablesText = formatCurrencyTotals(
    finance.openReceivablesByCurrency,
  );
  const collectedText = formatCurrencyTotals(finance.collectedByCurrency);
  const collectedHasOtherCurrency = finance.collectedByCurrency.some(
    (entry) => entry.currency !== displayCurrency,
  );
  const openHasOtherCurrency = finance.openReceivablesByCurrency.some(
    (entry) => entry.currency !== displayCurrency,
  );
  const collectedDisplayText =
    finance.collectedByCurrency.length > 0
      ? formatFinanceAmountMicros(
          displayCurrency !== 'AED' && !collectedHasOtherCurrency
            ? sumMinorTotalsToDisplayMicros(
                finance.collectedByCurrency,
                displayCurrency,
                exchangeRates,
              )
            : finance.collectedAedMicros !== undefined
              ? convertAedMicrosToDisplay(
                  finance.collectedAedMicros,
                  displayCurrency,
                  exchangeRates,
                )
              : sumMinorTotalsToDisplayMicros(
                  finance.collectedByCurrency,
                  displayCurrency,
                  exchangeRates,
                ),
          displayCurrency,
        )
      : '';
  const openReceivablesDisplayText =
    finance.openReceivablesByCurrency.length > 0
      ? formatFinanceAmountMicros(
          sumMinorTotalsToDisplayMicros(
            finance.openReceivablesByCurrency,
            displayCurrency,
            exchangeRates,
          ),
          displayCurrency,
        )
      : '';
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

  const currentMonthMrr = finance.currentMonthMrr ?? null;
  const activeFeeError = feeError ?? rosterError ?? null;
  const fxNote = buildExchangeRateNote(
    [
      ...finance.openReceivablesByCurrency
        .map((item) => item.currency)
        .filter((code): code is FinanceV2Currency => isFinanceV2Currency(code)),
      ...finance.collectedByCurrency
        .map((item) => item.currency)
        .filter((code): code is FinanceV2Currency => isFinanceV2Currency(code)),
      ...recurringSchedules
        .map((schedule) => schedule.currency)
        .filter((code): code is FinanceV2Currency => isFinanceV2Currency(code)),
    ],
    displayCurrency,
    exchangeRates,
  );

  const financeCurrencyQuery =
    displayCurrency === 'AED' ? '' : `&financeCurrency=${displayCurrency}`;
  const financeInvoicesLink = `/delivery?view=finance&financeView=documents${financeCurrencyQuery}`;
  const financeRecurringLink = `/delivery?view=finance&financeView=documents&financeDocSection=recurring${financeCurrencyQuery}`;
  const financeHomeLink = `/delivery?view=finance${financeCurrencyQuery}`;

  const openFeeEditor = () => {
    setFeeCurrency(finance.fee?.currency ?? 'AED');
    setFeeAmount(finance.fee ? String(finance.fee.amount / 100) : '');
    setFeeCadence(finance.fee?.cadence ?? 'MONTHLY');
    setFeeNotes(finance.fee?.notes ?? '');
    setSyncFeeToRecurring(false);
    setFeeError(null);
    setEditingFee(true);
  };

  const handleSaveFee = async (event: FormEvent) => {
    event.preventDefault();
    setFeeError(null);
    const minor = parseMajorToMinor(feeAmount);
    if (minor === null) {
      setFeeError(t`Enter a valid positive fee amount.`);
      return;
    }
    const ok = await onUpdateRoster({
      action: 'setFee',
      companyId,
      amount: minor,
      currency: feeCurrency,
      cadence: feeCadence,
      notes: feeNotes.trim(),
    });
    if (ok) {
      if (
        feeCadence === 'MONTHLY' &&
        syncFeeToRecurring &&
        recurringSchedules.length === 0
      ) {
        try {
          await mutateFinanceV2({
            variables: {
              input: {
                action: 'saveInvoiceSchedule',
                clientName: companyName,
                clientEmail: '',
                clientAddress: '',
                companyId,
                projectId:
                  hubClient.projects.length === 1
                    ? hubClient.projects[0].id
                    : null,
                currency: isFinanceV2Currency(feeCurrency)
                  ? feeCurrency
                  : 'AED',
                lineItems: [
                  {
                    label: t`${companyName} monthly retainer`,
                    description: '',
                    quantity: '1',
                    unitPriceMicros: (BigInt(minor) * 10_000n).toString(),
                    discountPercent: '0',
                  },
                ],
                billingDayOfMonth: 1,
                dueDayOfMonth: 17,
                startMonth: currentMonth,
                endMonth: null,
                notes: feeNotes.trim(),
                clientRequestId: createFinanceV2RequestId(),
              },
            },
          });
          await onRefreshHub();
          setEditingFee(false);
          setStatusMessage(
            t`Updated agreed fee and added ${companyName} to Finance → Recurring Invoices.`,
          );
          return;
        } catch (error) {
          setFeeError(
            error instanceof Error
              ? error.message
              : t`Agreed fee saved, but could not add to Finance → Recurring Invoices.`,
          );
          return;
        }
      }
      setEditingFee(false);
      setStatusMessage(t`Updated agreed fee for ${companyName}.`);
    }
  };

  const handleClearFee = async () => {
    setFeeError(null);
    const ok = await onUpdateRoster({ action: 'clearFee', companyId });
    if (ok) {
      setEditingFee(false);
      setStatusMessage(t`Cleared agreed fee for ${companyName}.`);
    }
  };

  const openInvoiceForm = (mode: InvoiceCreationMode) => {
    setInvoiceMode(mode);
    setInvoiceCurrency(
      finance.fee?.currency && isFinanceV2Currency(finance.fee.currency)
        ? finance.fee.currency
        : 'AED',
    );
    setInvoiceAmount(finance.fee ? String(finance.fee.amount / 100) : '');
    setInvoiceTitle(defaultTitleForMode(mode));
    setInvoiceEmail('');
    setInvoiceIssueDate(resolvedToday);
    setInvoiceDueDate(addDaysIso(resolvedToday, 14));
    setScheduleStartMonth(currentMonth);
    setScheduleEndMonth('');
    setScheduleBillingDay('1');
    setScheduleDueDay('17');
    setInvoiceProjectId(
      hubClient.projects.length === 1 ? hubClient.projects[0].id : '',
    );
    setInvoiceNotes('');
    setInvoiceRequestId(createFinanceV2RequestId());
    setInvoiceError(null);
    setStatusMessage(null);
    setCreatingInvoice(true);
  };

  const closeInvoiceForm = () => {
    setCreatingInvoice(false);
    setInvoiceError(null);
    setInvoiceRequestId(createFinanceV2RequestId());
    onConsumeInvoiceMode?.();
  };

  const switchInvoiceMode = (nextMode: InvoiceCreationMode) => {
    const previousDefault = defaultTitleForMode(invoiceMode);
    setInvoiceMode(nextMode);
    if (!invoiceTitle.trim() || invoiceTitle === previousDefault) {
      setInvoiceTitle(defaultTitleForMode(nextMode));
    }
    setInvoiceError(null);
    setInvoiceRequestId(createFinanceV2RequestId());
  };

  const handleCreateInvoice = async (event: FormEvent) => {
    event.preventDefault();
    setInvoiceError(null);

    const trimmedTitle = invoiceTitle.trim();
    if (!trimmedTitle) {
      setInvoiceError(t`Enter a line item description for this invoice.`);
      return;
    }

    const micros = parseMoneyMicros(invoiceAmount);
    if (
      !micros ||
      BigInt(micros) <= 0n ||
      !isFinanceV2AmountMicrosWithinLimit(micros)
    ) {
      setInvoiceError(t`Enter a valid positive invoice amount.`);
      return;
    }

    const trimmedEmail = invoiceEmail.trim();
    if (trimmedEmail && !EMAIL_PATTERN.test(trimmedEmail)) {
      setInvoiceError(t`Enter a valid client email address.`);
      return;
    }

    if (invoiceMode === 'one_off') {
      if (!isValidIsoDate(invoiceIssueDate)) {
        setInvoiceError(t`Choose a valid issue date.`);
        return;
      }
      if (!isValidIsoDate(invoiceDueDate)) {
        setInvoiceError(t`Choose a valid due date.`);
        return;
      }
      if (invoiceDueDate < invoiceIssueDate) {
        setInvoiceError(
          t`Invoice due date cannot be earlier than the issue date.`,
        );
        return;
      }
    } else {
      const parsedBillingDay = Number.parseInt(scheduleBillingDay, 10);
      const parsedDueDay = Number.parseInt(scheduleDueDay, 10);
      if (
        !Number.isInteger(parsedBillingDay) ||
        parsedBillingDay < 1 ||
        parsedBillingDay > 31
      ) {
        setInvoiceError(t`Billing day must be between 1 and 31.`);
        return;
      }
      if (
        !Number.isInteger(parsedDueDay) ||
        parsedDueDay < 1 ||
        parsedDueDay > 31
      ) {
        setInvoiceError(t`Due day must be between 1 and 31.`);
        return;
      }
      const trimmedStart = scheduleStartMonth.trim();
      const trimmedEnd = scheduleEndMonth.trim();
      if (!isValidYearMonth(trimmedStart)) {
        setInvoiceError(t`Enter a valid start month (YYYY-MM).`);
        return;
      }
      if (trimmedEnd && !isValidYearMonth(trimmedEnd)) {
        setInvoiceError(t`Enter a valid end month (YYYY-MM).`);
        return;
      }
      if (trimmedEnd && trimmedEnd < trimmedStart) {
        setInvoiceError(t`End month cannot be earlier than start month.`);
        return;
      }
    }

    setInvoiceSaving(true);
    const validProjectId = hubClient.projects.some(
      (project) => project.id === invoiceProjectId,
    )
      ? invoiceProjectId
      : null;
    try {
      const lineItems = [
        {
          label: trimmedTitle,
          description: '',
          quantity: '1',
          unitPriceMicros: micros,
          discountPercent: '0',
        },
      ];
      if (invoiceMode === 'one_off') {
        const response = await mutateFinanceV2({
          variables: {
            input: {
              action: 'saveInvoice',
              clientName: companyName,
              clientEmail: trimmedEmail,
              clientAddress: '',
              companyId,
              projectId: validProjectId,
              currency: invoiceCurrency,
              issueDate: invoiceIssueDate,
              dueDate: invoiceDueDate,
              lineItems,
              notes: invoiceNotes.trim(),
              clientRequestId: invoiceRequestId,
            },
          },
        });
        const invoiceNumber =
          typeof response.data?.changeDeliveryFinanceV2?.invoiceNumber ===
          'string'
            ? response.data.changeDeliveryFinanceV2.invoiceNumber
            : null;
        await onRefreshHub();
        closeInvoiceForm();
        setStatusMessage(
          invoiceNumber
            ? t`Created invoice ${invoiceNumber} for ${companyName}. It now appears in Finance → Invoices for payment collection.`
            : t`Created one-off invoice for ${companyName}. It now appears in Finance → Invoices for payment collection.`,
        );
      } else {
        const response = await mutateFinanceV2({
          variables: {
            input: {
              action: 'saveInvoiceSchedule',
              clientName: companyName,
              clientEmail: trimmedEmail,
              clientAddress: '',
              companyId,
              projectId: validProjectId,
              currency: invoiceCurrency,
              lineItems,
              billingDayOfMonth: Number.parseInt(scheduleBillingDay, 10),
              dueDayOfMonth: Number.parseInt(scheduleDueDay, 10),
              startMonth: scheduleStartMonth.trim(),
              endMonth: scheduleEndMonth.trim() || null,
              notes: invoiceNotes.trim(),
              clientRequestId: invoiceRequestId,
            },
          },
        });
        const autoNumber =
          typeof response.data?.changeDeliveryFinanceV2
            ?.autoCreatedInvoiceNumber === 'string'
            ? response.data.changeDeliveryFinanceV2.autoCreatedInvoiceNumber
            : null;
        await onRefreshHub();
        closeInvoiceForm();
        setStatusMessage(
          autoNumber
            ? t`Created recurring invoice schedule for ${companyName} and auto-created ${autoNumber}. Income is recognized only when you enter payments in Finance.`
            : t`Created recurring invoice schedule for ${companyName}. It now appears in Finance → Recurring Invoices for billing and collection.`,
        );
      }
    } catch (error) {
      // Retain invoiceRequestId across identical retries after network timeouts;
      // input changes rotate it so edited retries get a fresh key.
      setInvoiceError(
        error instanceof Error
          ? error.message
          : t`Unable to create this invoice. Please check your inputs and try again.`,
      );
    } finally {
      setInvoiceSaving(false);
    }
  };

  const today = resolvedToday;

  return (
    <StyledDeliveryCard aria-label={t`Client billing and invoices`}>
      <StyledDeliveryStack>
        <StyledDeliveryRow>
          <div>
            <h3>{t`Billing & invoices (${displayCurrency})`}</h3>
            <small>
              {collectedDisplayText ||
              openReceivablesDisplayText ||
              activeRecurringDisplayText ? (
                <>
                  {collectedDisplayText
                    ? t`Collected: ${collectedDisplayText}${collectedHasOtherCurrency && collectedText ? ` (${collectedText})` : ''}`
                    : ''}
                  {collectedDisplayText && openReceivablesDisplayText
                    ? ' · '
                    : ''}
                  {openReceivablesDisplayText
                    ? t`Open: ${openReceivablesDisplayText}${openHasOtherCurrency && openReceivablesText ? ` (${openReceivablesText})` : ''}`
                    : ''}
                  {(collectedDisplayText || openReceivablesDisplayText) &&
                  activeRecurringDisplayText
                    ? ' · '
                    : ''}
                  {activeRecurringDisplayText
                    ? t`Recurring: ${activeRecurringDisplayText}/mo`
                    : ''}
                </>
              ) : (
                <Trans>
                  Create one-off or recurring invoices here. Invoices sync to
                  Finance, where all payments are collected.
                </Trans>
              )}
              {displayCurrency !== 'AED' && fxNote ? ` · ${fxNote}` : ''}
            </small>
          </div>
          <StyledDeliveryRow>
            {onChangeDisplayCurrency && (
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <span>
                  <Trans>Display currency</Trans>
                </span>
                <select
                  aria-label={t`Client billing display currency`}
                  value={displayCurrency}
                  onChange={(event) =>
                    onChangeDisplayCurrency(
                      event.target.value as FinanceV2Currency,
                    )
                  }
                >
                  {FINANCE_V2_CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {finance.canManage && !creatingInvoice && (
              <>
                <StyledDeliveryButton
                  type="button"
                  data-primary="true"
                  onClick={() => openInvoiceForm('recurring')}
                >
                  <Trans>+ Recurring invoice</Trans>
                </StyledDeliveryButton>
                <StyledDeliveryButton
                  type="button"
                  onClick={() => openInvoiceForm('one_off')}
                >
                  <Trans>+ One-off invoice</Trans>
                </StyledDeliveryButton>
              </>
            )}
            <Link to={financeHomeLink}>
              <Trans>Full finance →</Trans>
            </Link>
          </StyledDeliveryRow>
        </StyledDeliveryRow>

        {statusMessage && <p role="status">{statusMessage}</p>}

        {/* Agreed fee block */}
        {!editingFee ? (
          <StyledFeeBanner>
            <div style={{ flex: 1, minWidth: '220px' }}>
              {finance.fee ? (
                <>
                  <div className="fee-amount">
                    <strong>
                      {formatMoneyMinor(
                        finance.fee.amount,
                        finance.fee.currency,
                      )}
                    </strong>
                    <span>{formatFeeCadenceShort(finance.fee.cadence)}</span>
                    {finance.fee.currency !== displayCurrency && (
                      <small>
                        {`≈ ${formatDisplayFromNative(
                          BigInt(Math.round(finance.fee.amount)) * 10_000n,
                          finance.fee.currency,
                        )}`}
                      </small>
                    )}
                    <StyledClientTag data-tone="iris">
                      {formatFeeCadenceLabel(finance.fee.cadence)}
                    </StyledClientTag>
                    {currentMonthMrr &&
                      (currentMonthMrr.status === 'ONE_TIME' ? (
                        <StyledClientTag>
                          <Trans>Excluded from MRR</Trans>
                        </StyledClientTag>
                      ) : (
                        <StyledClientTag
                          data-tone={
                            currentMonthMrr.status === 'PAID'
                              ? 'success'
                              : currentMonthMrr.status === 'PARTIAL'
                                ? 'warning'
                                : 'danger'
                          }
                        >
                          {currentMonthMrr.status === 'PAID'
                            ? t`Paid this month`
                            : currentMonthMrr.status === 'PARTIAL'
                              ? t`Partial (${currentMonthMrr.collectionPercent}%)`
                              : t`Unpaid this month`}
                        </StyledClientTag>
                      ))}
                  </div>
                  {currentMonthMrr && currentMonthMrr.status !== 'ONE_TIME' && (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                        marginTop: '8px',
                      }}
                    >
                      <small>
                        {currentMonthMrr.cadence === 'QUARTERLY'
                          ? t`Projected MRR: ${formatMoneyMinor(currentMonthMrr.monthlyEquivalentMinor, currentMonthMrr.currency)}/mo (${formatDisplayFromAed(currentMonthMrr.monthlyEquivalentAedMicros)})`
                          : t`Projected MRR: ${formatDisplayFromAed(currentMonthMrr.monthlyEquivalentAedMicros)}`}
                        {' · '}
                        {t`Collected this month: ${formatDisplayFromAed(currentMonthMrr.collectedThisMonthAedMicros)}`}
                        {BigInt(currentMonthMrr.remainingAedMicros) > 0n
                          ? t` · Remaining: ${formatDisplayFromAed(currentMonthMrr.remainingAedMicros)}`
                          : ''}
                      </small>
                      <StyledMrrProgressTrack
                        role="progressbar"
                        aria-label={t`Current month MRR collection progress`}
                        aria-valuenow={currentMonthMrr.collectionPercent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <StyledMrrProgressFill
                          data-tone={
                            currentMonthMrr.status === 'PAID'
                              ? undefined
                              : currentMonthMrr.status === 'PARTIAL'
                                ? 'warning'
                                : 'iris'
                          }
                          style={{
                            width: `${currentMonthMrr.collectionPercent}%`,
                          }}
                        />
                      </StyledMrrProgressTrack>
                    </div>
                  )}
                  {currentMonthMrr &&
                    currentMonthMrr.status === 'ONE_TIME' &&
                    BigInt(currentMonthMrr.collectedThisMonthAedMicros) >
                      0n && (
                      <small>
                        {t`Collected this month: ${formatDisplayFromAed(currentMonthMrr.collectedThisMonthAedMicros)} · One-time fee (tracked outside MRR)`}
                      </small>
                    )}
                  {finance.fee.notes && <p>{finance.fee.notes}</p>}
                  {finance.fee.cadence === 'MONTHLY' &&
                    recurringSchedules.length === 0 &&
                    finance.canManage &&
                    !creatingInvoice && (
                      <StyledDeliveryRow style={{ marginTop: '8px' }}>
                        <small>
                          <Trans>
                            Not yet linked to Finance → Recurring Invoices.
                          </Trans>
                        </small>
                        <StyledDeliveryButton
                          type="button"
                          onClick={() => openInvoiceForm('recurring')}
                        >
                          <Trans>Add to Recurring Invoices</Trans>
                        </StyledDeliveryButton>
                      </StyledDeliveryRow>
                    )}
                  {activeFeeError && <p role="alert">{activeFeeError}</p>}
                </>
              ) : (
                <>
                  <strong>
                    <Trans>No agreed fee set</Trans>
                  </strong>
                  <p>
                    <Trans>
                      Set this client’s retainer or project fee to feed
                      Projected MRR and pre-fill new invoices.
                    </Trans>
                  </p>
                  {activeFeeError && <p role="alert">{activeFeeError}</p>}
                </>
              )}
            </div>
            {finance.canManage && (
              <StyledDeliveryRow>
                <StyledDeliveryButton
                  type="button"
                  disabled={updatingRoster}
                  onClick={openFeeEditor}
                >
                  {finance.fee ? t`Edit fee` : t`Set agreed fee`}
                </StyledDeliveryButton>
                {finance.fee && (
                  <StyledClientSubtleButton
                    type="button"
                    disabled={updatingRoster}
                    onClick={() => void handleClearFee()}
                  >
                    <Trans>Clear</Trans>
                  </StyledClientSubtleButton>
                )}
              </StyledDeliveryRow>
            )}
          </StyledFeeBanner>
        ) : (
          <form onSubmit={(event) => void handleSaveFee(event)}>
            <StyledDeliveryStack>
              <StyledBillingFormGrid>
                <label>
                  <Trans>Currency</Trans>
                  <select
                    aria-label={t`Fee currency`}
                    value={feeCurrency}
                    onChange={(event) =>
                      setFeeCurrency(event.target.value as DeliveryCurrency)
                    }
                  >
                    {DELIVERY_CURRENCIES.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <Trans>Agreed amount</Trans>
                  <input
                    aria-label={t`Agreed fee amount`}
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    placeholder="2500"
                    value={feeAmount}
                    onChange={(event) => setFeeAmount(event.target.value)}
                  />
                </label>
                <label>
                  <Trans>Billing cadence</Trans>
                  <select
                    aria-label={t`Billing cadence`}
                    value={feeCadence}
                    onChange={(event) =>
                      setFeeCadence(event.target.value as ClientFeeCadence)
                    }
                  >
                    {CLIENT_FEE_CADENCES.map((cadence) => (
                      <option key={cadence} value={cadence}>
                        {formatFeeCadenceLabel(cadence)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <Trans>Billing notes (optional)</Trans>
                  <input
                    aria-label={t`Fee notes`}
                    value={feeNotes}
                    maxLength={500}
                    placeholder={t`e.g. Due on the 1st`}
                    onChange={(event) => setFeeNotes(event.target.value)}
                  />
                </label>
              </StyledBillingFormGrid>
              <small>
                {feeCadence === 'MONTHLY'
                  ? t`Counts 100% toward current-month Projected MRR.`
                  : feeCadence === 'QUARTERLY'
                    ? t`Counts as 1/3 per month toward current-month Projected MRR.`
                    : t`Tracked separately as a one-time engagement (excluded from MRR).`}
              </small>
              {feeCadence === 'MONTHLY' && recurringSchedules.length === 0 && (
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={syncFeeToRecurring}
                    onChange={(event) =>
                      setSyncFeeToRecurring(event.target.checked)
                    }
                  />
                  <span>
                    <Trans>
                      Also add to Finance → Recurring Invoices (billing day 1,
                      due day 17)
                    </Trans>
                  </span>
                </label>
              )}
              {activeFeeError && <p role="alert">{activeFeeError}</p>}
              <StyledDeliveryRow>
                <StyledDeliveryButton
                  type="submit"
                  data-primary="true"
                  disabled={updatingRoster}
                >
                  {updatingRoster ? t`Saving…` : t`Save agreed fee`}
                </StyledDeliveryButton>
                <StyledDeliveryButton
                  type="button"
                  disabled={updatingRoster}
                  onClick={() => setEditingFee(false)}
                >
                  <Trans>Cancel</Trans>
                </StyledDeliveryButton>
              </StyledDeliveryRow>
            </StyledDeliveryStack>
          </form>
        )}

        {/* Create Invoice form — Recurring vs One-off (Normal); collection happens only in Finance */}
        {creatingInvoice && finance.canManage && (
          <form
            noValidate
            onChange={() => setInvoiceRequestId(createFinanceV2RequestId())}
            onSubmit={(event) => void handleCreateInvoice(event)}
          >
            <StyledDeliveryCard>
              <StyledDeliveryStack>
                <StyledDeliveryRow>
                  <strong>
                    {invoiceMode === 'recurring' ? (
                      <Trans>Create recurring invoice schedule</Trans>
                    ) : (
                      <Trans>Create one-off invoice</Trans>
                    )}
                  </strong>
                  <StyledDeliveryRow
                    role="group"
                    aria-label={t`Invoice billing type`}
                  >
                    <StyledDeliveryButton
                      type="button"
                      aria-pressed={invoiceMode === 'recurring'}
                      data-primary={invoiceMode === 'recurring'}
                      onClick={() => switchInvoiceMode('recurring')}
                    >
                      <Trans>Recurring (Monthly)</Trans>
                    </StyledDeliveryButton>
                    <StyledDeliveryButton
                      type="button"
                      aria-pressed={invoiceMode === 'one_off'}
                      data-primary={invoiceMode === 'one_off'}
                      onClick={() => switchInvoiceMode('one_off')}
                    >
                      <Trans>One-off (Normal Invoice)</Trans>
                    </StyledDeliveryButton>
                  </StyledDeliveryRow>
                </StyledDeliveryRow>

                <StyledBillingFormGrid>
                  <label>
                    <Trans>Description</Trans>
                    <input
                      aria-label={t`Invoice description`}
                      required
                      maxLength={240}
                      value={invoiceTitle}
                      onChange={(event) => setInvoiceTitle(event.target.value)}
                    />
                  </label>
                  <label>
                    <Trans>Currency</Trans>
                    <select
                      aria-label={t`Invoice currency`}
                      value={invoiceCurrency}
                      onChange={(event) =>
                        setInvoiceCurrency(
                          event.target.value as FinanceV2Currency,
                        )
                      }
                    >
                      {FINANCE_V2_CURRENCIES.map((code) => (
                        <option key={code} value={code}>
                          {code}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {invoiceMode === 'recurring' ? (
                      <Trans>Monthly amount</Trans>
                    ) : (
                      <Trans>Amount</Trans>
                    )}
                    <input
                      aria-label={t`Invoice amount`}
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      placeholder="2500"
                      value={invoiceAmount}
                      onChange={(event) => setInvoiceAmount(event.target.value)}
                    />
                  </label>

                  {invoiceMode === 'one_off' ? (
                    <>
                      <label>
                        <Trans>Invoiced date</Trans>
                        <input
                          aria-label={t`Invoiced date`}
                          type="date"
                          required
                          value={invoiceIssueDate}
                          onChange={(event) =>
                            setInvoiceIssueDate(event.target.value)
                          }
                        />
                      </label>
                      <label>
                        <Trans>Due date</Trans>
                        <input
                          aria-label={t`Invoice due date`}
                          type="date"
                          required
                          value={invoiceDueDate}
                          onChange={(event) =>
                            setInvoiceDueDate(event.target.value)
                          }
                        />
                      </label>
                    </>
                  ) : (
                    <>
                      <label>
                        <Trans>Start month (YYYY-MM)</Trans>
                        <input
                          aria-label={t`Recurring start month`}
                          required
                          value={scheduleStartMonth}
                          placeholder="2026-11"
                          onChange={(event) =>
                            setScheduleStartMonth(event.target.value)
                          }
                        />
                      </label>
                      <label>
                        <Trans>Billing day (1–31)</Trans>
                        <input
                          aria-label={t`Billing day of month`}
                          type="number"
                          min={1}
                          max={31}
                          required
                          value={scheduleBillingDay}
                          onChange={(event) =>
                            setScheduleBillingDay(event.target.value)
                          }
                        />
                      </label>
                      <label>
                        <Trans>Due day (1–31)</Trans>
                        <input
                          aria-label={t`Due day of month`}
                          type="number"
                          min={1}
                          max={31}
                          required
                          value={scheduleDueDay}
                          onChange={(event) =>
                            setScheduleDueDay(event.target.value)
                          }
                        />
                      </label>
                      <label>
                        <Trans>End month (optional)</Trans>
                        <input
                          aria-label={t`Recurring end month`}
                          value={scheduleEndMonth}
                          placeholder={t`Leave blank until stopped`}
                          onChange={(event) =>
                            setScheduleEndMonth(event.target.value)
                          }
                        />
                      </label>
                    </>
                  )}

                  {hubClient.projects.length > 0 && (
                    <label>
                      <Trans>Project (optional)</Trans>
                      <select
                        aria-label={t`Billing project`}
                        value={invoiceProjectId}
                        onChange={(event) =>
                          setInvoiceProjectId(event.target.value)
                        }
                      >
                        <option value="">{t`Client-level (no project)`}</option>
                        {hubClient.projects.map((project) => (
                          <option key={project.id} value={project.id}>
                            {project.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <label>
                    <Trans>Client email (optional)</Trans>
                    <input
                      aria-label={t`Client email`}
                      type="email"
                      maxLength={240}
                      placeholder="billing@client.com"
                      value={invoiceEmail}
                      onChange={(event) => setInvoiceEmail(event.target.value)}
                    />
                  </label>
                  <label>
                    <Trans>Notes (optional)</Trans>
                    <input
                      aria-label={t`Invoice notes`}
                      maxLength={500}
                      placeholder={t`Payment terms or details`}
                      value={invoiceNotes}
                      onChange={(event) => setInvoiceNotes(event.target.value)}
                    />
                  </label>
                </StyledBillingFormGrid>

                <small>
                  {invoiceMode === 'recurring' ? (
                    <Trans>
                      Appears in Finance → Quotes &amp; Invoices → Recurring
                      Invoices. Monthly invoices are generated and payments are
                      collected in Finance.
                    </Trans>
                  ) : (
                    <Trans>
                      Appears in Finance → Quotes &amp; Invoices → Invoices with
                      a branded PDF. Payment collection is recorded in Finance.
                    </Trans>
                  )}
                </small>

                {invoiceError && <p role="alert">{invoiceError}</p>}

                <StyledDeliveryRow>
                  <StyledDeliveryButton
                    type="submit"
                    data-primary="true"
                    disabled={invoiceSaving}
                  >
                    {invoiceSaving
                      ? t`Saving…`
                      : invoiceMode === 'recurring'
                        ? t`Save recurring invoice`
                        : t`Create invoice`}
                  </StyledDeliveryButton>
                  <StyledDeliveryButton
                    type="button"
                    disabled={invoiceSaving}
                    onClick={closeInvoiceForm}
                  >
                    <Trans>Cancel</Trans>
                  </StyledDeliveryButton>
                </StyledDeliveryRow>
              </StyledDeliveryStack>
            </StyledDeliveryCard>
          </form>
        )}

        {/* Linked Recurring Invoice Schedules */}
        {recurringSchedules.length > 0 && (
          <StyledDeliveryStack>
            <StyledDeliveryRow>
              <strong>
                {t`Recurring invoice schedules (${recurringSchedules.length})`}
              </strong>
              <Link to={financeRecurringLink}>
                <Trans>Manage in Finance →</Trans>
              </Link>
            </StyledDeliveryRow>
            <StyledLedgerList
              aria-label={t`Client recurring invoice schedules`}
            >
              {recurringSchedules.map((schedule) => {
                const currentPaidMicros =
                  schedule.currentMonthPaidMicros ?? '0';
                const currentMonthCurrency =
                  schedule.currentMonthCurrency ?? schedule.currency;
                const statusBadge =
                  schedule.currentMonthStatus === 'PAID'
                    ? { label: t`Paid this month`, tone: 'success' as const }
                    : schedule.currentMonthStatus === 'PARTIALLY_PAID'
                      ? {
                          label: t`Received ${formatFinanceAmountMicros(
                            currentPaidMicros,
                            currentMonthCurrency,
                          )}`,
                          tone: 'warning' as const,
                        }
                      : schedule.currentMonthStatus === 'VOID'
                        ? {
                            label: t`Voided this month`,
                            tone: undefined,
                          }
                        : schedule.currentMonthStatus === 'READY' ||
                            schedule.currentMonthStatus === 'SENT'
                          ? {
                              label: t`Invoiced · Unpaid`,
                              tone: 'warning' as const,
                            }
                          : null;
                return (
                  <StyledLedgerRow key={schedule.id}>
                    <div className="ledger-info">
                      <StyledDeliveryRow>
                        <strong>
                          {schedule.lineItemsSummary || schedule.clientName}
                        </strong>
                        <StyledClientTag
                          data-tone={
                            schedule.status === 'ACTIVE' ? 'success' : undefined
                          }
                        >
                          {schedule.status}
                        </StyledClientTag>
                        {statusBadge && (
                          <StyledClientTag data-tone={statusBadge.tone}>
                            {statusBadge.label}
                          </StyledClientTag>
                        )}
                      </StyledDeliveryRow>
                      <small>
                        {schedule.currentMonthStatus === 'VOID' &&
                        schedule.currentMonthIssueDate
                          ? t`${formatIsoDateShort(schedule.currentMonthIssueDate)} invoice voided`
                          : schedule.currentMonthIssueDate
                            ? t`Invoiced ${formatIsoDateShort(schedule.currentMonthIssueDate)}`
                            : schedule.latestInvoiceDate
                              ? t`Last invoiced ${formatIsoDateShort(schedule.latestInvoiceDate)}`
                              : t`Not invoiced yet`}
                        {' · '}
                        {t`Creates on day ${schedule.billingDayOfMonth} · Due day ${schedule.dueDayOfMonth} · Since ${schedule.startMonth}`}
                        {schedule.endMonth
                          ? ` · ${t`Ends ${schedule.endMonth}`}`
                          : ''}
                        {schedule.projectName
                          ? ` · ${schedule.projectName}`
                          : ''}
                      </small>
                    </div>
                    <div className="ledger-right">
                      <span className="ledger-amount">
                        {formatFinanceAmountMicros(
                          schedule.totalMicros,
                          schedule.currency,
                        )}
                        {t`/mo`}
                      </span>
                      {schedule.currency !== displayCurrency && (
                        <small>
                          {t`≈ ${formatDisplayFromNative(
                            schedule.totalMicros,
                            schedule.currency,
                          )}/mo`}
                        </small>
                      )}
                      <Link to={financeRecurringLink}>
                        <Trans>Manage in Finance →</Trans>
                      </Link>
                    </div>
                  </StyledLedgerRow>
                );
              })}
            </StyledLedgerList>
          </StyledDeliveryStack>
        )}

        {/* Client Invoices & Payment History (collection happens only in Finance) */}
        {finance.entries.length > 0 ? (
          <>
            <StyledLedgerList aria-label={t`Recent client billing entries`}>
              {(showAllEntries
                ? finance.entries
                : finance.entries.slice(0, 8)
              ).map((entry) => {
                const isOpenReceivable =
                  entry.category === 'RECEIVABLE' &&
                  (entry.status === 'OPEN' ||
                    entry.status === 'PARTIALLY_PAID');
                const isPartiallyPaid = entry.status === 'PARTIALLY_PAID';
                const isPaidEntry =
                  entry.category === 'INCOME' || entry.status === 'PAID';
                const isOverdue =
                  isOpenReceivable &&
                  Boolean(entry.dueDate) &&
                  (entry.dueDate as string) < today;
                const tone = isPaidEntry
                  ? 'success'
                  : isOverdue
                    ? 'danger'
                    : 'warning';
                const badgeLabel =
                  entry.category === 'INCOME'
                    ? t`Collected`
                    : entry.status === 'PAID'
                      ? t`Paid`
                      : isPartiallyPaid
                        ? t`Partially paid`
                        : isOverdue
                          ? t`Overdue`
                          : t`Open invoice`;

                const entryPayments = entry.payments ?? [];
                const hasMultiplePayments = entryPayments.length > 1;
                const resolvedPaidDate = entry.paidDate ?? entry.date;
                const entryMicros = (
                  BigInt(Math.round(entry.amount)) * 10_000n
                ).toString();

                return (
                  <StyledLedgerRow key={entry.id}>
                    <div className="ledger-info">
                      <StyledDeliveryRow>
                        <strong>{entry.title}</strong>
                        <StyledClientTag data-tone={tone}>
                          {badgeLabel}
                        </StyledClientTag>
                      </StyledDeliveryRow>
                      <small>
                        {isPaidEntry ? (
                          <>
                            {t`Paid ${formatIsoDateShort(resolvedPaidDate)}`}
                            {entry.category === 'RECEIVABLE'
                              ? ` · ${t`Invoiced ${formatIsoDateShort(entry.date)}`}`
                              : ''}
                          </>
                        ) : (
                          <>
                            {t`Invoiced ${formatIsoDateShort(entry.date)}`}
                            {entry.dueDate && isOpenReceivable
                              ? ` · ${t`Due ${formatIsoDateShort(entry.dueDate)}`}`
                              : ''}
                            {isPartiallyPaid &&
                            entry.paidDate &&
                            !hasMultiplePayments
                              ? ` · ${t`Paid ${formatIsoDateShort(entry.paidDate)}`}`
                              : ''}
                          </>
                        )}
                        {entry.projectName ? ` · ${entry.projectName}` : ''}
                        {entry.externalReference
                          ? ` · ${entry.externalReference}`
                          : ''}
                      </small>

                      {hasMultiplePayments && (
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '4px',
                            marginTop: '6px',
                          }}
                        >
                          {entryPayments.map((payment) => (
                            <small key={payment.id}>
                              {t`Paid ${formatMoneyMinor(payment.amount, payment.currency)} on ${formatIsoDateShort(payment.date)}`}
                            </small>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="ledger-right">
                      <span className="ledger-amount">
                        {formatMoneyMinor(entry.amount, entry.currency)}
                      </span>
                      {entry.currency !== displayCurrency && (
                        <small>
                          {`≈ ${formatDisplayFromNative(
                            entryMicros,
                            entry.currency,
                          )}`}
                        </small>
                      )}
                      {isOpenReceivable && (
                        <Link to={financeInvoicesLink}>
                          <Trans>Collect in Finance →</Trans>
                        </Link>
                      )}
                    </div>
                  </StyledLedgerRow>
                );
              })}
            </StyledLedgerList>
            {finance.entries.length > 8 && (
              <div>
                <StyledClientSubtleButton
                  type="button"
                  onClick={() => setShowAllEntries((previous) => !previous)}
                >
                  {showAllEntries
                    ? t`Show recent 8`
                    : t`Show all ${finance.entries.length} entries`}
                </StyledClientSubtleButton>
              </div>
            )}
          </>
        ) : recurringSchedules.length === 0 ? (
          <small>
            <Trans>
              No invoices or recurring schedules for this client yet. Use the
              buttons above to create a recurring or one-off invoice in Finance.
            </Trans>
          </small>
        ) : null}
      </StyledDeliveryStack>
    </StyledDeliveryCard>
  );
};

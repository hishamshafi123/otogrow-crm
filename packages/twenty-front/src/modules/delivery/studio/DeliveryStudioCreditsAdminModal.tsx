import { useMutation, useQuery } from '@apollo/client/react';
import { styled } from '@linaria/react';
import { useState } from 'react';
import { IconBolt, IconRefresh, IconX } from 'twenty-ui/icon';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import {
  ADMIN_ADJUST_DELIVERY_STUDIO_CREDITS,
  GET_DELIVERY_STUDIO_ADMIN_CREDITS_OVERVIEW,
} from '@/delivery/studio/delivery-studio.graphql';
import {
  formatCredits,
  formatUsdEstimate,
  type StudioAdminCreditAccountDTO,
  type StudioAdminCreditsOverviewDTO,
} from '@/delivery/studio/delivery-studio.types';

const StyledBackdrop = styled.div`
  align-items: center;
  backdrop-filter: blur(4px);
  background: rgba(15, 23, 42, 0.56);
  display: flex;
  inset: 0;
  justify-content: center;
  padding: 20px;
  position: fixed;
  z-index: 10020;
`;

const StyledModal = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 16px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.35);
  display: flex;
  flex-direction: column;
  max-height: 90vh;
  max-width: 980px;
  overflow: hidden;
  width: 100%;
`;

const StyledHeader = styled.div`
  align-items: center;
  border-bottom: 1px solid ${themeCssVariables.border.color.medium};
  display: flex;
  justify-content: space-between;
  padding: 16px 20px;
`;

const StyledTitleGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;

  h2 {
    align-items: center;
    color: ${themeCssVariables.font.color.primary};
    display: inline-flex;
    font-size: 16px;
    font-weight: 700;
    gap: 8px;
    margin: 0;
  }

  p {
    color: ${themeCssVariables.font.color.tertiary};
    font-size: 12px;
    margin: 0;
  }
`;

const StyledBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
  overflow-y: auto;
  padding: 18px 20px 22px;
`;

const StyledKpiGrid = styled.div`
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(4, minmax(0, 1fr));

  @media (max-width: 780px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
`;

const StyledKpiCard = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;

  small {
    color: ${themeCssVariables.font.color.tertiary};
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
  }

  strong {
    color: ${themeCssVariables.font.color.primary};
    font-size: 18px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
`;

const StyledTableWrap = styled.div`
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 12px;
  overflow-x: auto;
`;

const StyledTable = styled.table`
  border-collapse: collapse;
  font-size: 12.5px;
  width: 100%;

  th,
  td {
    border-bottom: 1px solid ${themeCssVariables.border.color.light};
    padding: 10px 12px;
    text-align: left;
    vertical-align: middle;
  }

  th {
    background: ${themeCssVariables.background.secondary};
    color: ${themeCssVariables.font.color.tertiary};
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  tr:last-child td {
    border-bottom: none;
  }
`;

const StyledBadge = styled.span<{ tone: 'ok' | 'neg' | 'neutral' }>`
  background: ${({ tone }) =>
    tone === 'neg'
      ? themeCssVariables.color.transparent.red3
      : tone === 'ok'
        ? themeCssVariables.color.transparent.turquoise3
        : themeCssVariables.background.transparent.light};
  border-radius: 999px;
  color: ${({ tone }) =>
    tone === 'neg'
      ? themeCssVariables.color.red11
      : tone === 'ok'
        ? themeCssVariables.color.turquoise11
        : themeCssVariables.font.color.secondary};
  display: inline-flex;
  font-size: 11.5px;
  font-weight: 700;
  padding: 3px 9px;
  white-space: nowrap;
`;

const StyledActionRow = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`;

const StyledSmallBtn = styled.button<{ primary?: boolean }>`
  background: ${({ primary }) =>
    primary
      ? themeCssVariables.color.iris9
      : themeCssVariables.background.secondary};
  border: 1px solid
    ${({ primary }) =>
      primary
        ? themeCssVariables.color.iris9
        : themeCssVariables.border.color.medium};
  border-radius: 7px;
  color: ${({ primary }) =>
    primary ? '#fff' : themeCssVariables.font.color.primary};
  cursor: pointer;
  font-size: 11.5px;
  font-weight: 600;
  padding: 4px 8px;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
`;

const StyledEditBar = styled.div`
  align-items: flex-end;
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 12px;
  display: grid;
  gap: 10px;
  grid-template-columns: 1.3fr 1fr 1fr 1.6fr auto;
  padding: 12px 14px;

  @media (max-width: 820px) {
    grid-template-columns: 1fr 1fr;
  }

  label {
    color: ${themeCssVariables.font.color.secondary};
    display: flex;
    flex-direction: column;
    font-size: 11px;
    font-weight: 600;
    gap: 4px;
  }

  input {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: 8px;
    color: ${themeCssVariables.font.color.primary};
    font-size: 12.5px;
    padding: 6px 9px;
  }
`;

const StyledSectionHeader = styled.div`
  align-items: center;
  display: flex;
  justify-content: space-between;

  h3 {
    color: ${themeCssVariables.font.color.primary};
    font-size: 13.5px;
    font-weight: 700;
    margin: 0;
  }

  small {
    color: ${themeCssVariables.font.color.tertiary};
    font-size: 11.5px;
  }
`;

type Props = {
  onClose: () => void;
  onUpdated?: () => Promise<void> | void;
};

export const DeliveryStudioCreditsAdminModal = ({
  onClose,
  onUpdated,
}: Props) => {
  const { data, loading, refetch } = useQuery<{
    deliveryStudioAdminCreditsOverview?: StudioAdminCreditsOverviewDTO;
  }>(GET_DELIVERY_STUDIO_ADMIN_CREDITS_OVERVIEW, {
    fetchPolicy: 'network-only',
  });

  const [adjustCredits, { loading: saving }] = useMutation(
    ADMIN_ADJUST_DELIVERY_STUDIO_CREDITS,
  );

  const [editingAccount, setEditingAccount] =
    useState<StudioAdminCreditAccountDTO | null>(null);
  const [addBonus, setAddBonus] = useState('0');
  const [setAllotment, setSetAllotment] = useState('500');
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const overview = data?.deliveryStudioAdminCreditsOverview;

  const handleQuickAdjust = async (
    account: StudioAdminCreditAccountDTO,
    patch: {
      addBonusCredits?: number;
      setAllottedCredits?: number;
      setMonthlyAllotmentCredits?: number;
      resetCycleUsage?: boolean;
      notes?: string;
    },
    successLabel: string,
  ) => {
    setError(null);
    setFeedback(null);
    try {
      await adjustCredits({
        variables: {
          input: {
            memberId: account.memberId,
            memberName: account.memberName,
            memberEmail: account.memberEmail,
            ...patch,
          },
        },
      });
      await refetch();
      if (onUpdated) await onUpdated();
      setFeedback(successLabel);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update member credits.',
      );
    }
  };

  const handleSaveCustomEdit = async () => {
    if (!editingAccount) return;
    const bonusNum = Number(addBonus || 0);
    const allotNum = Number(setAllotment || editingAccount.allottedCredits);
    await handleQuickAdjust(
      editingAccount,
      {
        ...(Number.isFinite(bonusNum) && bonusNum !== 0
          ? { addBonusCredits: bonusNum }
          : {}),
        ...(Number.isFinite(allotNum) && allotNum >= 0
          ? {
              setAllottedCredits: allotNum,
              setMonthlyAllotmentCredits: allotNum,
            }
          : {}),
        notes: notes.trim() || undefined,
      },
      `Updated credits for ${editingAccount.memberName}.`,
    );
    setEditingAccount(null);
  };

  return (
    <StyledBackdrop onClick={onClose}>
      <StyledModal onClick={(e) => e.stopPropagation()}>
        <StyledHeader>
          <StyledTitleGroup>
            <h2>
              <IconBolt size={18} />
              Admin Credits & Actual Cost Ledger
            </h2>
            <p>
              Soft credit tracking (10 cr = $1.00 USD). Balances can go negative
              without blocking editors. Actual USD costs are visible only to
              admins.
            </p>
          </StyledTitleGroup>
          <div style={{ display: 'flex', gap: 8 }}>
            <StyledSmallBtn type="button" onClick={() => void refetch()}>
              <IconRefresh size={13} /> Refresh
            </StyledSmallBtn>
            <StyledSmallBtn type="button" onClick={onClose}>
              <IconX size={14} />
            </StyledSmallBtn>
          </div>
        </StyledHeader>

        <StyledBody>
          {error && (
            <div
              style={{
                background: themeCssVariables.color.transparent.red3,
                borderRadius: 8,
                color: themeCssVariables.color.red11,
                fontSize: 12.5,
                padding: '8px 12px',
              }}
            >
              {error}
            </div>
          )}
          {feedback && (
            <div
              style={{
                background: themeCssVariables.color.transparent.turquoise3,
                borderRadius: 8,
                color: themeCssVariables.color.turquoise11,
                fontSize: 12.5,
                padding: '8px 12px',
              }}
            >
              {feedback}
            </div>
          )}

          {loading && !overview ? (
            <div
              style={{
                color: themeCssVariables.font.color.tertiary,
                fontSize: 13,
                padding: 24,
                textAlign: 'center',
              }}
            >
              Loading workspace credits overview…
            </div>
          ) : overview ? (
            <>
              <StyledKpiGrid>
                <StyledKpiCard>
                  <small>Total Credits Used</small>
                  <strong>{formatCredits(overview.totals.totalUsedCredits)}</strong>
                </StyledKpiCard>
                <StyledKpiCard>
                  <small>Actual Provider Spend (USD)</small>
                  <strong>
                    {formatUsdEstimate(overview.totals.totalActualUsdSpent)}
                  </strong>
                </StyledKpiCard>
                <StyledKpiCard>
                  <small>Net Team Balance</small>
                  <strong>
                    {formatCredits(overview.totals.totalBalanceCredits)}
                  </strong>
                </StyledKpiCard>
                <StyledKpiCard>
                  <small>Soft-Overdraft Accounts</small>
                  <strong
                    style={{
                      color:
                        overview.totals.negativeAccountsCount > 0
                          ? themeCssVariables.color.red11
                          : undefined,
                    }}
                  >
                    {overview.totals.negativeAccountsCount}
                  </strong>
                </StyledKpiCard>
              </StyledKpiGrid>

              {editingAccount && (
                <StyledEditBar>
                  <label>
                    Member
                    <input value={editingAccount.memberName} disabled />
                  </label>
                  <label>
                    Allotment (cr)
                    <input
                      type="number"
                      min={0}
                      step={50}
                      value={setAllotment}
                      onChange={(e) => setSetAllotment(e.target.value)}
                    />
                  </label>
                  <label>
                    Add Bonus (+ / − cr)
                    <input
                      type="number"
                      step={50}
                      value={addBonus}
                      onChange={(e) => setAddBonus(e.target.value)}
                    />
                  </label>
                  <label>
                    Admin Note
                    <input
                      placeholder="e.g. Monthly top-up"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <StyledSmallBtn
                      type="button"
                      primary
                      disabled={saving}
                      onClick={() => void handleSaveCustomEdit()}
                    >
                      Save
                    </StyledSmallBtn>
                    <StyledSmallBtn
                      type="button"
                      onClick={() => setEditingAccount(null)}
                    >
                      Cancel
                    </StyledSmallBtn>
                  </div>
                </StyledEditBar>
              )}

              <StyledSectionHeader>
                <h3>Team Member Accounts ({overview.accounts.length})</h3>
                <small>
                  Click +100 / +500 for instant top-ups or Edit for custom
                  allotments
                </small>
              </StyledSectionHeader>

              <StyledTableWrap>
                <StyledTable>
                  <thead>
                    <tr>
                      <th>Team Member</th>
                      <th>Balance</th>
                      <th>Allotted + Bonus</th>
                      <th>Used</th>
                      <th>Actual USD</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.accounts.map((acc) => (
                      <tr key={acc.memberId}>
                        <td>
                          <div style={{ fontWeight: 600 }}>
                            {acc.memberName || 'Team Member'}
                          </div>
                          {acc.memberEmail && (
                            <div
                              style={{
                                color: themeCssVariables.font.color.tertiary,
                                fontSize: 11,
                              }}
                            >
                              {acc.memberEmail}
                            </div>
                          )}
                        </td>
                        <td>
                          <StyledBadge tone={acc.isNegative ? 'neg' : 'ok'}>
                            {formatCredits(acc.balanceCredits)}
                            {acc.isNegative ? ' (Overdraft)' : ''}
                          </StyledBadge>
                        </td>
                        <td>
                          {formatCredits(acc.allottedCredits)}
                          {acc.bonusCredits !== 0
                            ? ` + ${formatCredits(acc.bonusCredits)}`
                            : ''}
                        </td>
                        <td>{formatCredits(acc.usedCredits)}</td>
                        <td style={{ fontWeight: 600 }}>
                          {formatUsdEstimate(acc.actualUsdSpent)}
                        </td>
                        <td>
                          <StyledActionRow>
                            <StyledSmallBtn
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                void handleQuickAdjust(
                                  acc,
                                  { addBonusCredits: 100, notes: 'Quick +100 cr top-up' },
                                  `Added +100 cr to ${acc.memberName}.`,
                                )
                              }
                            >
                              +100 cr
                            </StyledSmallBtn>
                            <StyledSmallBtn
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                void handleQuickAdjust(
                                  acc,
                                  { addBonusCredits: 500, notes: 'Quick +500 cr top-up' },
                                  `Added +500 cr to ${acc.memberName}.`,
                                )
                              }
                            >
                              +500 cr
                            </StyledSmallBtn>
                            <StyledSmallBtn
                              type="button"
                              disabled={saving}
                              onClick={() => {
                                setEditingAccount(acc);
                                setSetAllotment(String(acc.allottedCredits));
                                setAddBonus('0');
                                setNotes(acc.notes || '');
                              }}
                            >
                              Edit
                            </StyledSmallBtn>
                            <StyledSmallBtn
                              type="button"
                              disabled={saving}
                              onClick={() =>
                                void handleQuickAdjust(
                                  acc,
                                  {
                                    resetCycleUsage: true,
                                    notes: 'Cycle usage reset by admin',
                                  },
                                  `Reset usage cycle for ${acc.memberName}.`,
                                )
                              }
                            >
                              Reset
                            </StyledSmallBtn>
                          </StyledActionRow>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </StyledTable>
              </StyledTableWrap>

              <StyledSectionHeader>
                <h3>Recent Generation & Credit Ledger</h3>
                <small>Last {overview.recentLedger.length} events</small>
              </StyledSectionHeader>

              <StyledTableWrap>
                <StyledTable>
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Action</th>
                      <th>Description</th>
                      <th>Credits</th>
                      <th>Actual USD</th>
                      <th>Balance After</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.recentLedger.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          style={{
                            color: themeCssVariables.font.color.tertiary,
                            textAlign: 'center',
                          }}
                        >
                          No credit activity recorded yet.
                        </td>
                      </tr>
                    ) : (
                      overview.recentLedger.map((entry) => (
                        <tr key={entry.id}>
                          <td style={{ whiteSpace: 'nowrap', fontSize: 11.5 }}>
                            {new Date(entry.createdAt).toLocaleString()}
                          </td>
                          <td>
                            <StyledBadge tone="neutral">
                              {entry.actionKind}
                            </StyledBadge>
                          </td>
                          <td>
                            <div>{entry.description}</div>
                            {entry.modelKey && (
                              <small
                                style={{
                                  color: themeCssVariables.font.color.tertiary,
                                }}
                              >
                                {entry.modelKey}
                                {entry.providerUsed
                                  ? ` · ${entry.providerUsed}`
                                  : ''}
                              </small>
                            )}
                          </td>
                          <td
                            style={{
                              color:
                                entry.creditsDelta < 0
                                  ? themeCssVariables.color.red11
                                  : themeCssVariables.color.turquoise11,
                              fontWeight: 700,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {entry.creditsDelta > 0 ? '+' : ''}
                            {formatCredits(entry.creditsDelta)}
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {entry.actualUsdCost && entry.actualUsdCost > 0
                              ? formatUsdEstimate(entry.actualUsdCost)
                              : '—'}
                          </td>
                          <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>
                            {formatCredits(entry.balanceAfter)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </StyledTable>
              </StyledTableWrap>
            </>
          ) : null}
        </StyledBody>
      </StyledModal>
    </StyledBackdrop>
  );
};

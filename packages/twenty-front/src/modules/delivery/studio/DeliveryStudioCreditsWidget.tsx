import { useQuery } from '@apollo/client/react';
import { styled } from '@linaria/react';
import { useNavigate } from 'react-router-dom';
import { IconBolt } from 'twenty-ui/icon';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import { GET_DELIVERY_STUDIO_MY_CREDITS } from '@/delivery/studio/delivery-studio.graphql';
import {
  formatCredits,
  type StudioMyCreditsDTO,
} from '@/delivery/studio/delivery-studio.types';

const StyledCard = styled.button<{ isNegative: boolean }>`
  align-items: stretch;
  background: ${({ isNegative }) =>
    isNegative
      ? themeCssVariables.color.transparent.red2
      : themeCssVariables.background.secondary};
  border: 1px solid
    ${({ isNegative }) =>
      isNegative
        ? themeCssVariables.color.transparent.red6
        : themeCssVariables.border.color.medium};
  border-radius: 10px;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 8px 4px 4px;
  padding: 9px 10px;
  text-align: left;
  transition:
    background-color 140ms ease,
    border-color 140ms ease;
  width: calc(100% - 8px);

  &:hover {
    border-color: ${({ isNegative }) =>
      isNegative
        ? themeCssVariables.color.red8
        : themeCssVariables.color.iris7};
  }
`;

const StyledTopRow = styled.div`
  align-items: center;
  display: flex;
  justify-content: space-between;
  gap: 6px;
`;

const StyledLabel = styled.span`
  align-items: center;
  color: ${themeCssVariables.font.color.tertiary};
  display: inline-flex;
  font-size: 10.5px;
  font-weight: 700;
  gap: 4px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
`;

const StyledBalance = styled.span<{ isNegative: boolean }>`
  color: ${({ isNegative }) =>
    isNegative
      ? themeCssVariables.color.red11
      : themeCssVariables.font.color.primary};
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
`;

const StyledTrack = styled.div`
  background: ${themeCssVariables.background.transparent.light};
  border-radius: 999px;
  height: 5px;
  overflow: hidden;
  width: 100%;
`;

const StyledFill = styled.div<{ isNegative: boolean }>`
  background: ${({ isNegative }) =>
    isNegative ? themeCssVariables.color.red9 : themeCssVariables.color.iris9};
  border-radius: 999px;
  height: 100%;
  transition: width 220ms ease;
`;

const StyledFooter = styled.div`
  color: ${themeCssVariables.font.color.tertiary};
  display: flex;
  font-size: 10.5px;
  justify-content: space-between;
  gap: 4px;
`;

export const DeliveryStudioCreditsWidget = () => {
  const navigate = useNavigate();
  const { data } = useQuery<{ deliveryStudioMyCredits?: StudioMyCreditsDTO }>(
    GET_DELIVERY_STUDIO_MY_CREDITS,
    {
      fetchPolicy: 'cache-and-network',
      pollInterval: 30000,
    },
  );

  const credits = data?.deliveryStudioMyCredits;
  if (!credits) return null;

  const totalPool = Math.max(
    1,
    Number(credits.allottedCredits || 0) + Number(credits.bonusCredits || 0),
  );
  const used = Number(credits.usedCredits || 0);
  const balance = Number(credits.balanceCredits || 0);
  const isNegative = balance < 0;
  const pct = isNegative
    ? 100
    : Math.max(0, Math.min(100, Math.round((balance / totalPool) * 100)));

  return (
    <StyledCard
      type="button"
      isNegative={isNegative}
      title={
        isNegative
          ? 'Soft credit tracking active — you can keep generating; balance is tracked for admin review.'
          : 'AI Studio credit balance. Click to open AI Studio.'
      }
      onClick={() => navigate('/delivery?view=ai-studio')}
    >
      <StyledTopRow>
        <StyledLabel>
          <IconBolt size={12} />
          AI Credits
        </StyledLabel>
        <StyledBalance isNegative={isNegative}>
          {formatCredits(balance)}
        </StyledBalance>
      </StyledTopRow>
      <StyledTrack>
        <StyledFill isNegative={isNegative} style={{ width: `${pct}%` }} />
      </StyledTrack>
      <StyledFooter>
        <span>{formatCredits(used)} used</span>
        <span>
          {isNegative ? 'Soft overdraft' : `of ${formatCredits(totalPool)}`}
        </span>
      </StyledFooter>
    </StyledCard>
  );
};

import { useMemo, useState } from 'react';
import { useMutation, useQuery } from '@apollo/client/react';
import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import {
  GET_DELIVERY_PORTAL_DRIVE_REVIEWS,
  RESOLVE_DELIVERY_PORTAL_DRIVE_REVIEW,
} from '@/delivery/deliverables/delivery-deliverables.queries';
import {
  StyledDeliveryBadge,
  StyledDeliveryButton,
  StyledDeliveryCard,
  StyledDeliveryRow,
  StyledDeliveryStack,
} from '@/delivery/deliveryStyles';

type InternalDriveReviewRow = {
  id: string;
  companyId: string;
  driveRootFolderId: string;
  projectLabel: string;
  driveFolderId: string | null;
  driveFolderName: string;
  driveFileId: string;
  driveFileName: string;
  driveWebUrl: string | null;
  decision: 'PENDING' | 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENT';
  isWinner: boolean;
  authorName: string;
  authorType: string;
  comment: string;
  timestampSec: number | null;
  resolvedAt: string | null;
  resolvedById: string | null;
  createdAt: string;
};

type InternalDriveReviewsPayload = {
  summary: {
    totalReviewedFiles: number;
    approvedCount: number;
    changesRequestedCount: number;
    unresolvedChangesCount: number;
    winnerCount: number;
  };
  reviews: InternalDriveReviewRow[];
};

type FilterKey = 'ALL' | 'OPEN_CHANGES' | 'APPROVED' | 'WINNERS';

const formatTs = (sec: number): string => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const StyledReviewRow = styled.div`
  border: 1px solid ${themeCssVariables.border.color.medium};
  background: ${themeCssVariables.background.secondary};
  border-radius: ${themeCssVariables.border.radius.md};
  padding: ${themeCssVariables.spacing[3]};
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
`;

export const ClientPortalDriveReviewsCard = ({
  companyId,
}: {
  companyId: string;
}) => {
  const [filter, setFilter] = useState<FilterKey>('ALL');
  const [projectFilter, setProjectFilter] = useState<string>('ALL');

  const { data, loading, refetch } = useQuery<{
    deliveryPortalDriveReviews: InternalDriveReviewsPayload;
  }>(GET_DELIVERY_PORTAL_DRIVE_REVIEWS, {
    variables: { companyId },
    fetchPolicy: 'cache-and-network',
  });

  const [resolveReview, { loading: resolving }] = useMutation(
    RESOLVE_DELIVERY_PORTAL_DRIVE_REVIEW,
  );

  const payload = data?.deliveryPortalDriveReviews;
  const reviews = payload?.reviews ?? [];
  const summary = payload?.summary;

  const projectLabels = useMemo(() => {
    const set = new Set<string>();
    for (const r of reviews) {
      if (r.projectLabel) set.add(r.projectLabel);
    }
    return Array.from(set);
  }, [reviews]);

  const filteredReviews = useMemo(
    () =>
      reviews.filter((r) => {
        if (projectFilter !== 'ALL' && r.projectLabel !== projectFilter) {
          return false;
        }
        if (filter === 'OPEN_CHANGES') {
          return r.decision === 'CHANGES_REQUESTED' && !r.resolvedAt;
        }
        if (filter === 'APPROVED') {
          return r.decision === 'APPROVED';
        }
        if (filter === 'WINNERS') {
          return r.isWinner;
        }
        return true;
      }),
    [reviews, filter, projectFilter],
  );

  const handleToggleResolved = async (row: InternalDriveReviewRow) => {
    await resolveReview({
      variables: {
        reviewId: row.id,
        resolved: !row.resolvedAt,
      },
    });
    await refetch();
  };

  return (
    <StyledDeliveryCard>
      <StyledDeliveryStack>
        <StyledDeliveryRow style={{ justifyContent: 'space-between' }}>
          <div>
            <h3 style={{ margin: 0 }}>
              Client Portal Video Approvals &amp; Change Requests
            </h3>
            <small style={{ opacity: 0.72 }}>
              Live feedback submitted by the client directly on Google Drive
              videos across all linked projects.
            </small>
          </div>
          <StyledDeliveryRow>
            {summary && (
              <>
                <StyledDeliveryBadge>
                  ✓ {summary.approvedCount} Approved
                </StyledDeliveryBadge>
                {summary.unresolvedChangesCount > 0 && (
                  <StyledDeliveryBadge>
                    ⚠ {summary.unresolvedChangesCount} Open Change
                    {summary.unresolvedChangesCount === 1 ? '' : 's'}
                  </StyledDeliveryBadge>
                )}
                {summary.winnerCount > 0 && (
                  <StyledDeliveryBadge>
                    ★ {summary.winnerCount} Winner
                    {summary.winnerCount === 1 ? '' : 's'}
                  </StyledDeliveryBadge>
                )}
              </>
            )}
            <StyledDeliveryButton type="button" onClick={() => void refetch()}>
              Refresh
            </StyledDeliveryButton>
          </StyledDeliveryRow>
        </StyledDeliveryRow>

        {reviews.length > 0 && (
          <StyledDeliveryRow style={{ justifyContent: 'space-between' }}>
            <StyledDeliveryRow>
              {(
                [
                  { key: 'ALL', label: `All (${reviews.length})` },
                  {
                    key: 'OPEN_CHANGES',
                    label: `Open Changes (${summary?.unresolvedChangesCount ?? 0})`,
                  },
                  { key: 'APPROVED', label: 'Approved' },
                  { key: 'WINNERS', label: '★ Winners' },
                ] as const
              ).map((tab) => (
                <StyledDeliveryButton
                  key={tab.key}
                  type="button"
                  data-variant={filter === tab.key ? 'primary' : undefined}
                  onClick={() => setFilter(tab.key)}
                >
                  {tab.label}
                </StyledDeliveryButton>
              ))}
            </StyledDeliveryRow>

            {projectLabels.length > 1 && (
              <StyledDeliveryRow>
                <StyledDeliveryButton
                  type="button"
                  data-variant={projectFilter === 'ALL' ? 'primary' : undefined}
                  onClick={() => setProjectFilter('ALL')}
                >
                  All Projects
                </StyledDeliveryButton>
                {projectLabels.map((label) => (
                  <StyledDeliveryButton
                    key={label}
                    type="button"
                    data-variant={
                      projectFilter === label ? 'primary' : undefined
                    }
                    onClick={() => setProjectFilter(label)}
                  >
                    {label}
                  </StyledDeliveryButton>
                ))}
              </StyledDeliveryRow>
            )}
          </StyledDeliveryRow>
        )}

        {loading && !payload ? (
          <p style={{ margin: 0, opacity: 0.7 }}>
            Loading client Drive video feedback…
          </p>
        ) : filteredReviews.length === 0 ? (
          <p style={{ margin: 0, opacity: 0.72, fontSize: 13 }}>
            {reviews.length === 0
              ? 'No client portal Drive video reviews yet. When the client approves a video or requests changes from their portal, it will appear right here.'
              : 'No reviews match the current filter.'}
          </p>
        ) : (
          <StyledDeliveryStack>
            {filteredReviews.map((row) => (
              <StyledReviewRow key={row.id}>
                <StyledDeliveryRow style={{ justifyContent: 'space-between' }}>
                  <StyledDeliveryRow>
                    <StyledDeliveryBadge>
                      {row.decision === 'APPROVED'
                        ? '✓ Approved'
                        : row.decision === 'CHANGES_REQUESTED'
                          ? row.resolvedAt
                            ? '✓ Change Resolved'
                            : '⚠ Changes Requested'
                          : 'Note'}
                    </StyledDeliveryBadge>
                    {row.isWinner && (
                      <StyledDeliveryBadge>★ Winner</StyledDeliveryBadge>
                    )}
                    <strong>{row.driveFileName}</strong>
                    <span style={{ fontSize: 12, opacity: 0.7 }}>
                      {row.projectLabel}
                      {row.driveFolderName ? ` / ${row.driveFolderName}` : ''}
                    </span>
                  </StyledDeliveryRow>

                  <StyledDeliveryRow>
                    {row.driveWebUrl && (
                      <a
                        href={row.driveWebUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ fontSize: 12 }}
                      >
                        Open in Drive ↗
                      </a>
                    )}
                    {row.decision === 'CHANGES_REQUESTED' && (
                      <StyledDeliveryButton
                        type="button"
                        disabled={resolving}
                        onClick={() => void handleToggleResolved(row)}
                      >
                        {row.resolvedAt ? 'Reopen Change' : 'Mark Resolved ✓'}
                      </StyledDeliveryButton>
                    )}
                  </StyledDeliveryRow>
                </StyledDeliveryRow>

                {row.comment && (
                  <div style={{ fontSize: 13, lineHeight: 1.45 }}>
                    {row.timestampSec !== null && (
                      <strong style={{ marginRight: 6 }}>
                        @{formatTs(row.timestampSec)}
                      </strong>
                    )}
                    {row.comment}
                  </div>
                )}

                <small style={{ opacity: 0.65 }}>
                  By {row.authorName} •{' '}
                  {new Date(row.createdAt).toLocaleString()}
                </small>
              </StyledReviewRow>
            ))}
          </StyledDeliveryStack>
        )}
      </StyledDeliveryStack>
    </StyledDeliveryCard>
  );
};

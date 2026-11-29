import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { styled } from '@linaria/react';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import { REACT_APP_SERVER_BASE_URL } from '~/config';

export type PortalDriveProjectSummary = {
  id: string;
  rootFolderId: string;
  label: string;
  folderName: string;
  webViewLink: string | null;
  isPrimary: boolean;
  approvedCount: number;
  changesRequestedCount: number;
  winnerCount: number;
};

export type PortalDriveReviewItem = {
  id: string;
  decision: 'PENDING' | 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENT';
  comment: string;
  timestampSec: number | null;
  isWinner: boolean;
  authorName: string;
  authorType: string;
  resolvedAt: string | null;
  createdAt: string;
};

export type PortalDriveFileItem = {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  thumbnailLink: string | null;
  modifiedTime: string | null;
  sequenceNumber: number | null;
  isVideo: boolean;
  isImage: boolean;
  streamUrl: string;
  downloadUrl: string;
  driveWebUrl: string | null;
  status: 'NEW' | 'SEEN' | 'APPROVED' | 'CHANGES_REQUESTED';
  isNew: boolean;
  isRecentlyAdded: boolean;
  isWinner: boolean;
  seenByClientAt: string | null;
  unresolvedChangesCount: number;
  reviews: PortalDriveReviewItem[];
};

type PortalDriveFolderItem = {
  id: string;
  name: string;
  webViewLink: string | null;
  modifiedTime?: string | null;
  sequenceNumber?: number | null;
  approvedCount: number;
  changesRequestedCount: number;
  winnerCount: number;
};

type PortalDriveBrowseResponse = {
  connected: boolean;
  projects: PortalDriveProjectSummary[];
  activeProject: PortalDriveProjectSummary | null;
  currentFolderId: string | null;
  currentFolderName: string | null;
  breadcrumbs: Array<{ id: string; name: string }>;
  topLevelFolders: PortalDriveFolderItem[];
  subfolders: PortalDriveFolderItem[];
  files: PortalDriveFileItem[];
  summary: {
    totalFiles: number;
    videoCount: number;
    newCount: number;
    approvedCount: number;
    changesRequestedCount: number;
    winnerCount: number;
  };
};

type StatusFilter = 'ALL' | 'NEW' | 'CHANGES_REQUESTED' | 'APPROVED' | 'WINNERS';

type ClientPortalDriveLibraryTabProps = {
  accentColor: string;
  initialProjects: PortalDriveProjectSummary[];
  selectedRootFolderId: string | null;
  onSelectRootFolderId: (rootFolderId: string) => void;
  defaultAuthorName: string;
  onReviewMutated?: () => void;
  onUnauthorized?: () => void;
};

const apiUrl = (path: string) =>
  `${REACT_APP_SERVER_BASE_URL.replace(/\/$/, '')}${path}`;

const toSafeHttpUrl = (raw: string | null | undefined): string | null => {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
};

const formatFileSize = (bytes: number): string => {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

const formatTimestamp = (sec: number): string => {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
};

const formatShortDate = (iso: string | null | undefined): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

const StyledStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
`;

const StyledCard = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 14px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
`;

const StyledRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
`;

const StyledProjectGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
`;

const StyledProjectCard = styled.button<{ active?: boolean }>`
  text-align: left;
  cursor: pointer;
  padding: 14px 16px;
  border-radius: 12px;
  border: 1.5px solid
    ${({ active }) =>
      active
        ? themeCssVariables.color.blue
        : themeCssVariables.border.color.medium};
  background: ${({ active }) =>
    active
      ? themeCssVariables.background.transparent.blue
      : themeCssVariables.background.secondary};
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: border-color 0.15s ease, background 0.15s ease;

  &:hover {
    border-color: ${themeCssVariables.color.blue};
  }
`;

const StyledPillButton = styled.button<{ active?: boolean }>`
  cursor: pointer;
  border-radius: 999px;
  padding: 7px 14px;
  font-size: 13px;
  font-weight: 600;
  border: 1px solid
    ${({ active }) =>
      active
        ? themeCssVariables.color.blue
        : themeCssVariables.border.color.medium};
  background: ${({ active }) =>
    active
      ? themeCssVariables.color.blue
      : themeCssVariables.background.secondary};
  color: ${({ active }) =>
    active ? themeCssVariables.grayScale.gray1 : themeCssVariables.font.color.primary};
  display: inline-flex;
  align-items: center;
  gap: 7px;
  transition: all 0.12s ease;

  &:hover {
    border-color: ${themeCssVariables.color.blue};
  }
`;

const StyledBreadcrumbRow = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 13px;
`;

const StyledBreadcrumbBtn = styled.button<{ current?: boolean }>`
  background: none;
  border: none;
  padding: 4px 8px;
  border-radius: 6px;
  cursor: ${({ current }) => (current ? 'default' : 'pointer')};
  font-size: 13px;
  font-weight: ${({ current }) => (current ? 700 : 500)};
  color: ${({ current }) =>
    current
      ? themeCssVariables.font.color.primary
      : themeCssVariables.font.color.secondary};

  &:hover {
    background: ${({ current }) =>
      current ? 'none' : themeCssVariables.background.tertiary};
  }
`;

const StyledFolderGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
  gap: 10px;
`;

const StyledFolderCard = styled.button`
  cursor: pointer;
  text-align: left;
  padding: 12px 14px;
  border-radius: 11px;
  border: 1px solid ${themeCssVariables.border.color.medium};
  background: ${themeCssVariables.background.secondary};
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-direction: column;
  gap: 6px;
  transition: border-color 0.12s ease, transform 0.12s ease;

  &:hover {
    border-color: ${themeCssVariables.color.blue};
    transform: translateY(-1px);
  }
`;

const StyledMediaGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(270px, 1fr));
  gap: 16px;
`;

const StyledFileCard = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 13px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
`;

const StyledThumbButton = styled.button`
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 10;
  border: none;
  padding: 0;
  background: ${themeCssVariables.background.tertiary};
  cursor: pointer;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  color: ${themeCssVariables.font.color.secondary};

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`;

const StyledBadge = styled.span<{
  tone?: 'neutral' | 'success' | 'warning' | 'info' | 'gold';
}>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 999px;
  padding: 3px 9px;
  font-size: 11px;
  font-weight: 700;
  background: ${({ tone }) =>
    tone === 'success'
      ? themeCssVariables.background.transparent.success
      : tone === 'warning'
        ? themeCssVariables.background.transparent.orange
        : tone === 'info'
          ? themeCssVariables.background.transparent.blue
          : tone === 'gold'
            ? themeCssVariables.background.transparent.orange
            : themeCssVariables.background.tertiary};
  color: ${({ tone }) =>
    tone === 'success'
      ? themeCssVariables.color.turquoise
      : tone === 'warning'
        ? themeCssVariables.color.orange
        : tone === 'info'
          ? themeCssVariables.color.blue
          : tone === 'gold'
            ? themeCssVariables.color.yellow
            : themeCssVariables.font.color.secondary};
`;

const StyledButton = styled.button<{
  primary?: boolean;
  tone?: 'default' | 'success' | 'warning';
}>`
  cursor: pointer;
  border-radius: 9px;
  padding: 8px 13px;
  font-size: 13px;
  font-weight: 600;
  border: 1px solid
    ${({ primary, tone }) =>
      tone === 'success'
        ? themeCssVariables.color.turquoise
        : tone === 'warning'
          ? themeCssVariables.color.orange
          : primary
            ? themeCssVariables.color.blue
            : themeCssVariables.border.color.medium};
  background: ${({ primary, tone }) =>
    tone === 'success'
      ? themeCssVariables.color.turquoise
      : tone === 'warning'
        ? themeCssVariables.color.orange
        : primary
          ? themeCssVariables.color.blue
          : themeCssVariables.background.secondary};
  color: ${({ primary, tone }) =>
    primary || tone === 'success' || tone === 'warning'
      ? themeCssVariables.grayScale.gray1
      : themeCssVariables.font.color.primary};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
`;

const StyledLinkBtn = styled.a`
  text-decoration: none;
  border-radius: 9px;
  padding: 8px 12px;
  font-size: 13px;
  font-weight: 600;
  border: 1px solid ${themeCssVariables.border.color.medium};
  background: ${themeCssVariables.background.secondary};
  color: ${themeCssVariables.font.color.primary};
  display: inline-flex;
  align-items: center;
  gap: 5px;
`;

const StyledInput = styled.input`
  border-radius: 9px;
  border: 1px solid ${themeCssVariables.border.color.medium};
  background: ${themeCssVariables.background.secondary};
  color: ${themeCssVariables.font.color.primary};
  padding: 8px 12px;
  font-size: 13px;
  min-width: 210px;
`;

const StyledTextarea = styled.textarea`
  width: 100%;
  box-sizing: border-box;
  border-radius: 10px;
  border: 1px solid ${themeCssVariables.border.color.medium};
  background: ${themeCssVariables.background.secondary};
  color: ${themeCssVariables.font.color.primary};
  padding: 10px 12px;
  font-size: 13px;
  min-height: 82px;
  resize: vertical;
  font-family: inherit;
`;

const StyledModalOverlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: rgba(10, 12, 18, 0.72);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
`;

const StyledModalShell = styled.div`
  width: min(1160px, 100%);
  max-height: 92vh;
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 16px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
`;

const StyledModalBody = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(320px, 0.95fr);
  overflow: auto;
  flex: 1;

  @media (max-width: 900px) {
    grid-template-columns: 1fr;
  }
`;

const StyledVideoStage = styled.div`
  background: #0b0d12;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 18px;
  gap: 12px;
  min-height: 360px;

  video,
  img {
    width: 100%;
    max-height: 62vh;
    border-radius: 10px;
    background: #000;
    object-fit: contain;
  }
`;

const StyledReviewSidebar = styled.div`
  border-left: 1px solid ${themeCssVariables.border.color.medium};
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow-y: auto;
`;

const StyledReviewNoteCard = styled.div`
  border: 1px solid ${themeCssVariables.border.color.medium};
  background: ${themeCssVariables.background.secondary};
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

export const ClientPortalDriveLibraryTab = ({
  accentColor,
  initialProjects,
  selectedRootFolderId,
  onSelectRootFolderId,
  defaultAuthorName,
  onReviewMutated,
  onUnauthorized,
}: ClientPortalDriveLibraryTabProps) => {
  const [browseData, setBrowseData] = useState<PortalDriveBrowseResponse | null>(
    null,
  );
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Inline video review modal state
  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [authorName, setAuthorName] = useState(defaultAuthorName);
  const [commentText, setCommentText] = useState('');
  const [pinnedSec, setPinnedSec] = useState<number | null>(null);
  const [currentVideoTimeSec, setCurrentVideoTimeSec] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [quickBusyFileId, setQuickBusyFileId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const browseReqCounter = useRef(0);

  useEffect(() => {
    if (defaultAuthorName && !authorName) {
      setAuthorName(defaultAuthorName);
    }
  }, [defaultAuthorName, authorName]);

  const effectiveRootId =
    selectedRootFolderId || initialProjects[0]?.rootFolderId || null;

  const fetchBrowse = useCallback(
    async (rootId: string | null, folderId: string | null) => {
      const reqId = ++browseReqCounter.current;
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (rootId) params.set('rootFolderId', rootId);
        if (folderId) params.set('folderId', folderId);
        const qs = params.toString() ? `?${params.toString()}` : '';
        const res = await fetch(apiUrl(`/portal/client/drive/browse${qs}`), {
          credentials: 'include',
        });
        if (reqId !== browseReqCounter.current) return;
        if (res.status === 401) {
          onUnauthorized?.();
          return;
        }
        if (!res.ok) {
          const json = (await res.json().catch(() => ({}))) as {
            message?: string;
          };
          setError(
            json.message ?? 'Could not load Google Drive folder right now.',
          );
          return;
        }
        const data = (await res.json()) as PortalDriveBrowseResponse;
        if (reqId !== browseReqCounter.current) return;
        setBrowseData(data);
        setCurrentFolderId(data.currentFolderId);
      } catch {
        if (reqId === browseReqCounter.current) {
          setError('Network error while loading your Google Drive folders.');
        }
      } finally {
        if (reqId === browseReqCounter.current) {
          setLoading(false);
        }
      }
    },
    [onUnauthorized],
  );

  useEffect(() => {
    void fetchBrowse(effectiveRootId, null);
  }, [effectiveRootId, fetchBrowse]);

  // Close review modal on Escape
  useEffect(() => {
    if (!activeFileId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveFileId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeFileId]);

  const projects = browseData?.projects ?? initialProjects;
  const activeProject = browseData?.activeProject ?? projects[0] ?? null;

  const filteredFiles = useMemo(() => {
    const files = browseData?.files ?? [];
    const q = searchQuery.trim().toLowerCase();
    return files.filter((file) => {
      if (statusFilter === 'NEW' && !file.isNew) return false;
      if (
        statusFilter === 'CHANGES_REQUESTED' &&
        file.status !== 'CHANGES_REQUESTED'
      ) {
        return false;
      }
      if (statusFilter === 'APPROVED' && file.status !== 'APPROVED') {
        return false;
      }
      if (statusFilter === 'WINNERS' && !file.isWinner) return false;
      if (q && !file.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [browseData?.files, searchQuery, statusFilter]);

  const activeFileIndex = useMemo(
    () =>
      activeFileId
        ? filteredFiles.findIndex((f) => f.id === activeFileId)
        : -1,
    [filteredFiles, activeFileId],
  );

  const activeFile = useMemo(() => {
    if (!activeFileId || !browseData) return null;
    return browseData.files.find((f) => f.id === activeFileId) ?? null;
  }, [activeFileId, browseData]);

  const markFileSeen = useCallback(
    async (file: PortalDriveFileItem) => {
      if (!file.isNew || !activeProject) return;
      try {
        const res = await fetch(apiUrl('/portal/client/drive/seen'), {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            driveRootFolderId: activeProject.rootFolderId,
            projectLabel: activeProject.label,
            driveFolderId: browseData?.currentFolderId ?? null,
            driveFolderName: browseData?.currentFolderName ?? '',
            driveFileId: file.id,
            driveFileName: file.name,
            driveWebUrl: file.driveWebUrl,
          }),
        });
        if (!res.ok) return;
        const json = (await res.json()) as { seenByClientAt?: string };
        setBrowseData((prev) => {
          if (!prev) return prev;
          const nextFiles = prev.files.map((item) =>
            item.id === file.id && item.status === 'NEW'
              ? {
                  ...item,
                  status: 'SEEN' as const,
                  isNew: false,
                  seenByClientAt:
                    json.seenByClientAt ?? new Date().toISOString(),
                }
              : item,
          );
          return {
            ...prev,
            files: nextFiles,
            summary: {
              ...prev.summary,
              newCount: nextFiles.filter((f) => f.isNew).length,
            },
          };
        });
      } catch {
        // non-blocking
      }
    },
    [activeProject, browseData?.currentFolderId, browseData?.currentFolderName],
  );

  const openFileModal = (file: PortalDriveFileItem) => {
    setActiveFileId(file.id);
    setCommentText('');
    setPinnedSec(null);
    setCurrentVideoTimeSec(0);
    setFeedbackBanner(null);
    if (file.isNew) {
      void markFileSeen(file);
    }
  };

  const applyFileStateUpdate = (
    fileId: string,
    fileState: {
      status: 'NEW' | 'SEEN' | 'APPROVED' | 'CHANGES_REQUESTED';
      isWinner: boolean;
      seenByClientAt: string | null;
      unresolvedChangesCount: number;
      reviews: PortalDriveReviewItem[];
    },
  ) => {
    setBrowseData((prev) => {
      if (!prev) return prev;
      const nextFiles = prev.files.map((f) =>
        f.id === fileId
          ? {
              ...f,
              status: fileState.status,
              isNew: fileState.status === 'NEW',
              isWinner: fileState.isWinner,
              seenByClientAt: fileState.seenByClientAt,
              unresolvedChangesCount: fileState.unresolvedChangesCount,
              reviews: fileState.reviews,
            }
          : f,
      );
      return {
        ...prev,
        files: nextFiles,
        summary: {
          totalFiles: nextFiles.length,
          videoCount: nextFiles.filter((f) => f.isVideo).length,
          newCount: nextFiles.filter((f) => f.isNew).length,
          approvedCount: nextFiles.filter((f) => f.status === 'APPROVED').length,
          changesRequestedCount: nextFiles.filter(
            (f) => f.status === 'CHANGES_REQUESTED',
          ).length,
          winnerCount: nextFiles.filter((f) => f.isWinner).length,
        },
      };
    });
  };

  const submitReviewAction = async (
    file: PortalDriveFileItem,
    decision: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENT',
    options?: {
      comment?: string;
      timestampSec?: number | null;
      isWinner?: boolean;
      isQuickAction?: boolean;
    },
  ) => {
    if (!activeProject) return;
    const note = (options?.comment ?? commentText).trim();
    if (
      (decision === 'CHANGES_REQUESTED' ||
        (decision === 'COMMENT' && options?.isWinner === undefined)) &&
      !note
    ) {
      setFeedbackBanner({
        tone: 'error',
        text: 'Add a short note explaining the change you need.',
      });
      return;
    }

    if (options?.isQuickAction) {
      setQuickBusyFileId(file.id);
    } else {
      setSubmitting(true);
      setFeedbackBanner(null);
    }

    try {
      const res = await fetch(apiUrl('/portal/client/drive/reviews'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          driveRootFolderId: activeProject.rootFolderId,
          projectLabel: activeProject.label,
          driveFolderId: browseData?.currentFolderId ?? null,
          driveFolderName: browseData?.currentFolderName ?? '',
          driveFileId: file.id,
          driveFileName: file.name,
          driveWebUrl: file.driveWebUrl,
          decision,
          comment: note,
          ...(options?.timestampSec !== undefined
            ? { timestampSec: options.timestampSec }
            : pinnedSec !== null && !options?.isQuickAction
              ? { timestampSec: pinnedSec }
              : {}),
          ...(options?.isWinner !== undefined
            ? { isWinner: options.isWinner }
            : {}),
          ...(authorName.trim() ? { authorName: authorName.trim() } : {}),
        }),
      });
      if (res.status === 401) {
        onUnauthorized?.();
        return;
      }
      const json = (await res.json().catch(() => ({}))) as {
        message?: string;
        fileState?: {
          status: 'NEW' | 'SEEN' | 'APPROVED' | 'CHANGES_REQUESTED';
          isWinner: boolean;
          seenByClientAt: string | null;
          unresolvedChangesCount: number;
          reviews: PortalDriveReviewItem[];
        };
      };
      if (!res.ok) {
        if (!options?.isQuickAction) {
          setFeedbackBanner({
            tone: 'error',
            text: json.message ?? 'Could not save your review.',
          });
        }
        return;
      }
      if (json.fileState) {
        applyFileStateUpdate(file.id, json.fileState);
      }
      if (!options?.isQuickAction) {
        setCommentText('');
        setPinnedSec(null);
        setFeedbackBanner({
          tone: 'success',
          text:
            decision === 'APPROVED'
              ? 'Approved and saved! Our team has been notified.'
              : decision === 'CHANGES_REQUESTED'
                ? 'Change request saved! Our editors will revise and upload an updated version.'
                : options?.isWinner !== undefined
                  ? options.isWinner
                    ? 'Marked as a Winner!'
                    : 'Removed Winner star.'
                  : 'Note saved.',
        });
      }
      onReviewMutated?.();
    } catch {
      if (!options?.isQuickAction) {
        setFeedbackBanner({
          tone: 'error',
          text: 'Network error while saving review. Please try again.',
        });
      }
    } finally {
      setSubmitting(false);
      setQuickBusyFileId(null);
    }
  };

  const handleSeekTo = (sec: number) => {
    if (videoRef.current) {
      videoRef.current.currentTime = Math.max(0, sec);
      void videoRef.current.play().catch(() => undefined);
    }
  };

  const handleSwitchProject = (rootFolderId: string) => {
    setActiveFileId(null);
    setStatusFilter('ALL');
    setSearchQuery('');
    onSelectRootFolderId(rootFolderId);
  };

  const handleNavigateFolder = (folderId: string | null) => {
    setActiveFileId(null);
    setStatusFilter('ALL');
    setSearchQuery('');
    void fetchBrowse(effectiveRootId, folderId);
  };

  const renderStatusBadge = (file: PortalDriveFileItem) => {
    if (file.status === 'APPROVED') {
      return <StyledBadge tone="success">✓ Approved</StyledBadge>;
    }
    if (file.status === 'CHANGES_REQUESTED') {
      return <StyledBadge tone="warning">⚠ Changes Requested</StyledBadge>;
    }
    if (file.isNew) {
      return <StyledBadge tone="info">● NEW</StyledBadge>;
    }
    return <StyledBadge tone="neutral">Seen</StyledBadge>;
  };

  return (
    <StyledStack>
      {/* Multi-Project Switcher */}
      {projects.length > 0 && (
        <StyledCard>
          <StyledRow style={{ justifyContent: 'space-between' }}>
            <div>
              <strong style={{ fontSize: 16 }}>
                {projects.length > 1
                  ? 'Select Project Workspace'
                  : activeProject?.label || 'Project Video Library'}
              </strong>
              <div style={{ fontSize: 12, opacity: 0.72, marginTop: 2 }}>
                {projects.length > 1
                  ? 'Switch between your projects to browse monthly folders, check newly added videos, approve creatives, or request revisions.'
                  : 'Browse your monthly folders, check newly added videos, approve creatives, or leave timestamped change notes.'}
              </div>
            </div>
            <StyledRow>
              {activeProject?.webViewLink &&
                toSafeHttpUrl(activeProject.webViewLink) && (
                  <StyledLinkBtn
                    href={toSafeHttpUrl(activeProject.webViewLink)!}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open Project in Drive ↗
                  </StyledLinkBtn>
                )}
              <StyledButton
                type="button"
                disabled={loading}
                onClick={() => void fetchBrowse(effectiveRootId, currentFolderId)}
              >
                {loading ? 'Syncing…' : '↻ Refresh'}
              </StyledButton>
            </StyledRow>
          </StyledRow>

          {projects.length > 1 && (
            <StyledProjectGrid>
              {projects.map((project) => {
                const isActive =
                  project.rootFolderId === activeProject?.rootFolderId;
                return (
                  <StyledProjectCard
                    key={project.rootFolderId}
                    type="button"
                    active={isActive}
                    style={isActive ? { borderColor: accentColor } : undefined}
                    onClick={() => handleSwitchProject(project.rootFolderId)}
                  >
                    <StyledRow style={{ justifyContent: 'space-between' }}>
                      <strong style={{ fontSize: 15 }}>{project.label}</strong>
                      {isActive && (
                        <StyledBadge tone="info">Active</StyledBadge>
                      )}
                    </StyledRow>
                    <StyledRow style={{ gap: 6 }}>
                      <StyledBadge tone="success">
                        ✓ {project.approvedCount} Approved
                      </StyledBadge>
                      {project.changesRequestedCount > 0 && (
                        <StyledBadge tone="warning">
                          ⚠ {project.changesRequestedCount} Changes
                        </StyledBadge>
                      )}
                      {project.winnerCount > 0 && (
                        <StyledBadge tone="gold">
                          ★ {project.winnerCount}
                        </StyledBadge>
                      )}
                    </StyledRow>
                  </StyledProjectCard>
                );
              })}
            </StyledProjectGrid>
          )}
        </StyledCard>
      )}

      {/* Top-Level Folder Quick Bar (e.g. November, October, September) */}
      {browseData && browseData.topLevelFolders.length > 0 && (
        <StyledCard style={{ padding: '14px 18px' }}>
          <StyledRow style={{ justifyContent: 'space-between' }}>
            <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.72 }}>
              FOLDERS IN {activeProject?.label?.toUpperCase() || 'PROJECT'}
            </span>
            <span style={{ fontSize: 12, opacity: 0.65 }}>
              Click any folder to jump straight into its videos
            </span>
          </StyledRow>
          <StyledRow>
            <StyledPillButton
              type="button"
              active={
                browseData.currentFolderId === activeProject?.rootFolderId
              }
              style={
                browseData.currentFolderId === activeProject?.rootFolderId
                  ? { background: accentColor, borderColor: accentColor }
                  : undefined
              }
              onClick={() => handleNavigateFolder(null)}
            >
              All Folders
            </StyledPillButton>
            {browseData.topLevelFolders.map((folder) => {
              const isInBranch = browseData.breadcrumbs.some(
                (crumb) => crumb.id === folder.id,
              );
              return (
                <StyledPillButton
                  key={folder.id}
                  type="button"
                  active={isInBranch}
                  style={
                    isInBranch
                      ? { background: accentColor, borderColor: accentColor }
                      : undefined
                  }
                  onClick={() => handleNavigateFolder(folder.id)}
                >
                  <span>📁 {folder.name}</span>
                  {folder.changesRequestedCount > 0 && (
                    <span
                      style={{
                        fontSize: 11,
                        padding: '1px 6px',
                        borderRadius: 999,
                        background: 'rgba(249, 115, 22, 0.2)',
                        color: isInBranch ? '#fff' : '#f97316',
                      }}
                    >
                      {folder.changesRequestedCount}
                    </span>
                  )}
                </StyledPillButton>
              );
            })}
          </StyledRow>
        </StyledCard>
      )}

      {/* Breadcrumbs + Filters + Content */}
      <StyledCard>
        {/* Breadcrumb bar */}
        <StyledRow style={{ justifyContent: 'space-between' }}>
          <StyledBreadcrumbRow>
            {(browseData?.breadcrumbs ?? []).map((crumb, idx, arr) => {
              const isLast = idx === arr.length - 1;
              return (
                <StyledRow key={crumb.id} style={{ gap: 4 }}>
                  {idx > 0 && <span style={{ opacity: 0.45 }}>/</span>}
                  <StyledBreadcrumbBtn
                    type="button"
                    current={isLast}
                    disabled={isLast}
                    onClick={() =>
                      handleNavigateFolder(idx === 0 ? null : crumb.id)
                    }
                  >
                    {crumb.name}
                  </StyledBreadcrumbBtn>
                </StyledRow>
              );
            })}
          </StyledBreadcrumbRow>

          {browseData && browseData.files.length > 0 && (
            <StyledRow style={{ gap: 6 }}>
              <StyledBadge tone="neutral">
                {browseData.summary.totalFiles} file
                {browseData.summary.totalFiles === 1 ? '' : 's'}
              </StyledBadge>
              {browseData.summary.newCount > 0 && (
                <StyledBadge tone="info">
                  ● {browseData.summary.newCount} New
                </StyledBadge>
              )}
              {browseData.summary.approvedCount > 0 && (
                <StyledBadge tone="success">
                  ✓ {browseData.summary.approvedCount} Approved
                </StyledBadge>
              )}
              {browseData.summary.changesRequestedCount > 0 && (
                <StyledBadge tone="warning">
                  ⚠ {browseData.summary.changesRequestedCount} Changes
                </StyledBadge>
              )}
            </StyledRow>
          )}
        </StyledRow>

        {error && (
          <div
            style={{
              padding: '10px 14px',
              borderRadius: 10,
              background: themeCssVariables.background.transparent.orange,
              color: themeCssVariables.color.orange,
              fontSize: 13,
            }}
          >
            {error}
          </div>
        )}

        {loading && !browseData && (
          <div style={{ padding: '28px 0', textAlign: 'center', opacity: 0.7 }}>
            Loading Google Drive folders and videos…
          </div>
        )}

        {/* Subfolders inside current folder (e.g. numbered folders 1..27 or sub-campaigns) */}
        {browseData && browseData.subfolders.length > 0 && (
          <StyledStack style={{ gap: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.68 }}>
              SUBFOLDERS ({browseData.subfolders.length})
            </div>
            <StyledFolderGrid>
              {browseData.subfolders.map((folder) => (
                <StyledFolderCard
                  key={folder.id}
                  type="button"
                  onClick={() => handleNavigateFolder(folder.id)}
                >
                  <StyledRow style={{ justifyContent: 'space-between' }}>
                    <strong style={{ fontSize: 14 }}>📁 {folder.name}</strong>
                  </StyledRow>
                  <StyledRow style={{ gap: 5 }}>
                    {folder.approvedCount > 0 && (
                      <StyledBadge tone="success">
                        ✓ {folder.approvedCount}
                      </StyledBadge>
                    )}
                    {folder.changesRequestedCount > 0 && (
                      <StyledBadge tone="warning">
                        ⚠ {folder.changesRequestedCount}
                      </StyledBadge>
                    )}
                    {folder.winnerCount > 0 && (
                      <StyledBadge tone="gold">
                        ★ {folder.winnerCount}
                      </StyledBadge>
                    )}
                    {folder.approvedCount === 0 &&
                      folder.changesRequestedCount === 0 &&
                      folder.modifiedTime && (
                        <span style={{ fontSize: 11, opacity: 0.62 }}>
                          Updated {formatShortDate(folder.modifiedTime)}
                        </span>
                      )}
                  </StyledRow>
                </StyledFolderCard>
              ))}
            </StyledFolderGrid>
          </StyledStack>
        )}

        {/* Filter & Search bar when files exist */}
        {browseData && browseData.files.length > 0 && (
          <StyledRow
            style={{
              justifyContent: 'space-between',
              paddingTop: 6,
              borderTop: `1px solid ${themeCssVariables.border.color.light}`,
            }}
          >
            <StyledRow style={{ gap: 6 }}>
              {(
                [
                  { key: 'ALL', label: `All (${browseData.summary.totalFiles})` },
                  { key: 'NEW', label: `New (${browseData.summary.newCount})` },
                  {
                    key: 'CHANGES_REQUESTED',
                    label: `Needs Changes (${browseData.summary.changesRequestedCount})`,
                  },
                  {
                    key: 'APPROVED',
                    label: `Approved (${browseData.summary.approvedCount})`,
                  },
                  {
                    key: 'WINNERS',
                    label: `★ Winners (${browseData.summary.winnerCount})`,
                  },
                ] as const
              ).map((tab) => (
                <StyledPillButton
                  key={tab.key}
                  type="button"
                  active={statusFilter === tab.key}
                  style={
                    statusFilter === tab.key
                      ? { background: accentColor, borderColor: accentColor }
                      : undefined
                  }
                  onClick={() => setStatusFilter(tab.key)}
                >
                  {tab.label}
                </StyledPillButton>
              ))}
            </StyledRow>

            <StyledInput
              type="search"
              placeholder="Search videos or files…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </StyledRow>
        )}

        {/* Files Grid */}
        {browseData && filteredFiles.length > 0 && (
          <StyledMediaGrid>
            {filteredFiles.map((file) => {
              const latestComment =
                file.reviews.length > 0
                  ? file.reviews[file.reviews.length - 1]
                  : null;
              const isQuickBusy = quickBusyFileId === file.id;

              return (
                <StyledFileCard key={file.id}>
                  <StyledThumbButton
                    type="button"
                    onClick={() => openFileModal(file)}
                  >
                    {file.thumbnailLink ? (
                      <img
                        src={file.thumbnailLink}
                        alt={file.name}
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <span style={{ fontSize: 28 }}>
                          {file.isVideo ? '▶' : file.isImage ? '🖼' : '📄'}
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 600 }}>
                          {file.isVideo
                            ? 'Click to Play & Review'
                            : file.isImage
                              ? 'Click to Preview'
                              : 'Open File'}
                        </span>
                      </div>
                    )}

                    {/* Top-left NEW / Winner overlays */}
                    <div
                      style={{
                        position: 'absolute',
                        top: 8,
                        left: 8,
                        display: 'flex',
                        gap: 6,
                      }}
                    >
                      {file.isNew && (
                        <span
                          style={{
                            background: '#2563eb',
                            color: '#fff',
                            borderRadius: 999,
                            padding: '2px 8px',
                            fontSize: 11,
                            fontWeight: 800,
                            letterSpacing: 0.4,
                          }}
                        >
                          NEW
                        </span>
                      )}
                      {file.isWinner && (
                        <span
                          style={{
                            background: '#eab308',
                            color: '#111',
                            borderRadius: 999,
                            padding: '2px 8px',
                            fontSize: 11,
                            fontWeight: 800,
                          }}
                        >
                          ★ WINNER
                        </span>
                      )}
                    </div>

                    {file.isVideo && (
                      <span
                        style={{
                          position: 'absolute',
                          bottom: 8,
                          right: 8,
                          background: 'rgba(0,0,0,0.72)',
                          color: '#fff',
                          borderRadius: 6,
                          padding: '2px 7px',
                          fontSize: 11,
                          fontWeight: 600,
                        }}
                      >
                        ▶ Video
                      </span>
                    )}
                  </StyledThumbButton>

                  <div
                    style={{
                      padding: 13,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 9,
                      flex: 1,
                    }}
                  >
                    <StyledRow style={{ justifyContent: 'space-between' }}>
                      {renderStatusBadge(file)}
                      <span style={{ fontSize: 11, opacity: 0.62 }}>
                        {formatFileSize(file.sizeBytes)}
                      </span>
                    </StyledRow>

                    <strong
                      style={{
                        fontSize: 14,
                        lineHeight: 1.35,
                        wordBreak: 'break-word',
                      }}
                    >
                      {file.name}
                    </strong>

                    <div style={{ fontSize: 11, opacity: 0.65 }}>
                      {file.modifiedTime
                        ? `Added ${formatShortDate(file.modifiedTime)}`
                        : ''}
                      {file.reviews.length > 0
                        ? ` • ${file.reviews.length} note${file.reviews.length === 1 ? '' : 's'}`
                        : ''}
                    </div>

                    {latestComment?.comment && (
                      <div
                        style={{
                          fontSize: 12,
                          padding: '6px 9px',
                          borderRadius: 8,
                          background: themeCssVariables.background.secondary,
                          opacity: 0.9,
                          lineHeight: 1.35,
                        }}
                      >
                        {latestComment.timestampSec !== null && (
                          <strong style={{ marginRight: 6 }}>
                            @{formatTimestamp(latestComment.timestampSec)}
                          </strong>
                        )}
                        “{latestComment.comment.slice(0, 95)}
                        {latestComment.comment.length > 95 ? '…' : ''}”
                      </div>
                    )}

                    <StyledRow style={{ marginTop: 'auto', paddingTop: 4 }}>
                      <StyledButton
                        type="button"
                        primary
                        style={{
                          flex: 1,
                          background: accentColor,
                          borderColor: accentColor,
                        }}
                        onClick={() => openFileModal(file)}
                      >
                        {file.isVideo ? 'Watch & Review' : 'Preview & Review'}
                      </StyledButton>
                      {file.status !== 'APPROVED' && (
                        <StyledButton
                          type="button"
                          title="Quick Approve"
                          disabled={isQuickBusy}
                          onClick={() =>
                            void submitReviewAction(file, 'APPROVED', {
                              comment: '',
                              isQuickAction: true,
                            })
                          }
                        >
                          {isQuickBusy ? '…' : '✓'}
                        </StyledButton>
                      )}
                      <StyledButton
                        type="button"
                        title={
                          file.isWinner
                            ? 'Remove Winner star'
                            : 'Star as Winner'
                        }
                        disabled={isQuickBusy}
                        onClick={() =>
                          void submitReviewAction(file, 'COMMENT', {
                            comment: '',
                            isWinner: !file.isWinner,
                            isQuickAction: true,
                          })
                        }
                      >
                        {file.isWinner ? '★' : '☆'}
                      </StyledButton>
                    </StyledRow>
                  </div>
                </StyledFileCard>
              );
            })}
          </StyledMediaGrid>
        )}

        {browseData &&
          !loading &&
          browseData.files.length === 0 &&
          browseData.subfolders.length === 0 && (
            <div
              style={{
                padding: '24px 12px',
                textAlign: 'center',
                opacity: 0.72,
                fontSize: 13,
              }}
            >
              This folder has no videos or subfolders yet.
            </div>
          )}

        {browseData &&
          !loading &&
          browseData.files.length > 0 &&
          filteredFiles.length === 0 && (
            <div
              style={{
                padding: '20px 12px',
                textAlign: 'center',
                opacity: 0.72,
                fontSize: 13,
              }}
            >
              No videos match your current filter. Click “All” to see everything
              in this folder.
            </div>
          )}
      </StyledCard>

      {/* Inline Video / Media Review Modal */}
      {activeFile && (
        <StyledModalOverlay onClick={() => setActiveFileId(null)}>
          <StyledModalShell onClick={(e) => e.stopPropagation()}>
            {/* Modal Header */}
            <StyledRow
              style={{
                justifyContent: 'space-between',
                padding: '14px 18px',
                borderBottom: `1px solid ${themeCssVariables.border.color.medium}`,
              }}
            >
              <StyledRow style={{ gap: 10 }}>
                {renderStatusBadge(activeFile)}
                {activeFile.isWinner && (
                  <StyledBadge tone="gold">★ Winner</StyledBadge>
                )}
                <strong style={{ fontSize: 15 }}>{activeFile.name}</strong>
              </StyledRow>

              <StyledRow style={{ gap: 8 }}>
                {filteredFiles.length > 1 && activeFileIndex >= 0 && (
                  <>
                    <StyledButton
                      type="button"
                      disabled={activeFileIndex <= 0}
                      onClick={() => {
                        const prev = filteredFiles[activeFileIndex - 1];
                        if (prev) openFileModal(prev);
                      }}
                    >
                      ← Prev
                    </StyledButton>
                    <span style={{ fontSize: 12, opacity: 0.7 }}>
                      {activeFileIndex + 1} / {filteredFiles.length}
                    </span>
                    <StyledButton
                      type="button"
                      disabled={activeFileIndex >= filteredFiles.length - 1}
                      onClick={() => {
                        const next = filteredFiles[activeFileIndex + 1];
                        if (next) openFileModal(next);
                      }}
                    >
                      Next →
                    </StyledButton>
                  </>
                )}
                <StyledButton
                  type="button"
                  onClick={() => setActiveFileId(null)}
                >
                  Close ✕
                </StyledButton>
              </StyledRow>
            </StyledRow>

            <StyledModalBody>
              {/* Left: Range-streamed Video / Image Player */}
              <StyledVideoStage>
                {activeFile.isVideo ? (
                  <video
                    key={activeFile.id}
                    ref={videoRef}
                    src={apiUrl(activeFile.streamUrl)}
                    controls
                    playsInline
                    onTimeUpdate={(e) =>
                      setCurrentVideoTimeSec(e.currentTarget.currentTime || 0)
                    }
                  />
                ) : activeFile.isImage ? (
                  <img
                    src={apiUrl(activeFile.streamUrl)}
                    alt={activeFile.name}
                  />
                ) : (
                  <div style={{ color: '#fff', textAlign: 'center', padding: 24 }}>
                    <div style={{ fontSize: 15, fontWeight: 600 }}>
                      {activeFile.name}
                    </div>
                    <div style={{ fontSize: 12, opacity: 0.75, marginTop: 6 }}>
                      Use Download or Open in Drive below to view this file.
                    </div>
                  </div>
                )}

                <StyledRow
                  style={{
                    width: '100%',
                    justifyContent: 'space-between',
                    color: '#e5e7eb',
                    fontSize: 12,
                  }}
                >
                  <span>
                    {activeProject?.label} • {browseData?.currentFolderName}
                    {activeFile.sizeBytes > 0
                      ? ` • ${formatFileSize(activeFile.sizeBytes)}`
                      : ''}
                  </span>
                  <StyledRow style={{ gap: 8 }}>
                    <StyledLinkBtn
                      href={apiUrl(activeFile.downloadUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      ↓ Download
                    </StyledLinkBtn>
                    {activeFile.driveWebUrl &&
                      toSafeHttpUrl(activeFile.driveWebUrl) && (
                        <StyledLinkBtn
                          href={toSafeHttpUrl(activeFile.driveWebUrl)!}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Open in Drive ↗
                        </StyledLinkBtn>
                      )}
                  </StyledRow>
                </StyledRow>
              </StyledVideoStage>

              {/* Right: Approval & Change Request Panel */}
              <StyledReviewSidebar>
                <StyledRow style={{ justifyContent: 'space-between' }}>
                  <strong style={{ fontSize: 15 }}>Review &amp; Approval</strong>
                  <StyledButton
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      void submitReviewAction(activeFile, 'COMMENT', {
                        comment: '',
                        isWinner: !activeFile.isWinner,
                      })
                    }
                  >
                    {activeFile.isWinner ? '★ Winner' : '☆ Mark Winner'}
                  </StyledButton>
                </StyledRow>

                {feedbackBanner && (
                  <div
                    style={{
                      padding: '9px 12px',
                      borderRadius: 9,
                      fontSize: 12,
                      fontWeight: 600,
                      background:
                        feedbackBanner.tone === 'success'
                          ? themeCssVariables.background.transparent.success
                          : themeCssVariables.background.transparent.orange,
                      color:
                        feedbackBanner.tone === 'success'
                          ? themeCssVariables.color.turquoise
                          : themeCssVariables.color.orange,
                    }}
                  >
                    {feedbackBanner.text}
                  </div>
                )}

                <StyledStack style={{ gap: 8 }}>
                  <label style={{ fontSize: 12, fontWeight: 600, opacity: 0.78 }}>
                    Your Name
                  </label>
                  <StyledInput
                    type="text"
                    placeholder="e.g. Sarah, Founder"
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box' }}
                  />
                </StyledStack>

                <StyledStack style={{ gap: 8 }}>
                  <StyledRow style={{ justifyContent: 'space-between' }}>
                    <label
                      style={{ fontSize: 12, fontWeight: 600, opacity: 0.78 }}
                    >
                      Revision Note or Comment
                    </label>
                    {activeFile.isVideo && (
                      <StyledButton
                        type="button"
                        style={{ padding: '4px 9px', fontSize: 11 }}
                        onClick={() =>
                          setPinnedSec(
                            pinnedSec !== null
                              ? null
                              : Math.floor(currentVideoTimeSec),
                          )
                        }
                      >
                        {pinnedSec !== null
                          ? `Pinned @ ${formatTimestamp(pinnedSec)} ✕`
                          : `⏱ Pin @ ${formatTimestamp(currentVideoTimeSec)}`}
                      </StyledButton>
                    )}
                  </StyledRow>
                  <StyledTextarea
                    placeholder="Need a hook tweak, caption adjustment, pacing change, or end screen edit? Describe it here — or click Approve Video if it's ready to launch!"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                  />
                </StyledStack>

                <StyledRow style={{ gap: 8 }}>
                  <StyledButton
                    type="button"
                    tone="success"
                    style={{ flex: 1 }}
                    disabled={submitting}
                    onClick={() =>
                      void submitReviewAction(activeFile, 'APPROVED')
                    }
                  >
                    ✓ Approve Video
                  </StyledButton>
                  <StyledButton
                    type="button"
                    tone="warning"
                    style={{ flex: 1 }}
                    disabled={submitting}
                    onClick={() =>
                      void submitReviewAction(activeFile, 'CHANGES_REQUESTED')
                    }
                  >
                    ⚠ Request Changes
                  </StyledButton>
                </StyledRow>

                <StyledButton
                  type="button"
                  disabled={submitting || !commentText.trim()}
                  onClick={() => void submitReviewAction(activeFile, 'COMMENT')}
                >
                  Post Note Only
                </StyledButton>

                {/* Review History Thread */}
                <StyledStack
                  style={{
                    gap: 8,
                    paddingTop: 10,
                    borderTop: `1px solid ${themeCssVariables.border.color.light}`,
                  }}
                >
                  <strong style={{ fontSize: 13 }}>
                    Feedback History ({activeFile.reviews.length})
                  </strong>
                  {activeFile.reviews.length === 0 ? (
                    <div style={{ fontSize: 12, opacity: 0.65 }}>
                      No reviews yet. Approve this video or add a timestamped
                      change request above.
                    </div>
                  ) : (
                    activeFile.reviews.map((rev) => (
                      <StyledReviewNoteCard key={rev.id}>
                        <StyledRow style={{ justifyContent: 'space-between' }}>
                          <StyledRow style={{ gap: 6 }}>
                            <strong style={{ fontSize: 12 }}>
                              {rev.authorName}
                            </strong>
                            <StyledBadge
                              tone={
                                rev.decision === 'APPROVED'
                                  ? 'success'
                                  : rev.decision === 'CHANGES_REQUESTED'
                                    ? 'warning'
                                    : 'neutral'
                              }
                            >
                              {rev.decision === 'APPROVED'
                                ? 'Approved'
                                : rev.decision === 'CHANGES_REQUESTED'
                                  ? rev.resolvedAt
                                    ? 'Change Resolved ✓'
                                    : 'Changes Requested'
                                  : 'Note'}
                            </StyledBadge>
                          </StyledRow>
                          <span style={{ fontSize: 11, opacity: 0.6 }}>
                            {formatShortDate(rev.createdAt)}
                          </span>
                        </StyledRow>

                        {rev.timestampSec !== null && (
                          <div>
                            <StyledPillButton
                              type="button"
                              style={{ padding: '2px 8px', fontSize: 11 }}
                              onClick={() => handleSeekTo(rev.timestampSec!)}
                            >
                              ⏱ Jump to {formatTimestamp(rev.timestampSec)}
                            </StyledPillButton>
                          </div>
                        )}

                        {rev.comment && (
                          <div style={{ fontSize: 13, lineHeight: 1.45 }}>
                            {rev.comment}
                          </div>
                        )}
                      </StyledReviewNoteCard>
                    ))
                  )}
                </StyledStack>
              </StyledReviewSidebar>
            </StyledModalBody>
          </StyledModalShell>
        </StyledModalOverlay>
      )}
    </StyledStack>
  );
};

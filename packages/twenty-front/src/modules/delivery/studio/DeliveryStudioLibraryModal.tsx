import { useMutation } from '@apollo/client/react';
import { styled } from '@linaria/react';
import { useStore } from 'jotai';
import { useEffect, useMemo, useState } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import {
  ARCHIVE_DELIVERY_STUDIO_PRESET,
  ARCHIVE_DELIVERY_STUDIO_REFERENCE_VIDEO,
  CLEAR_DELIVERY_STUDIO_PRESET_IMAGE,
  CREATE_DELIVERY_STUDIO_AUTOMATED_AVATAR,
  CREATE_DELIVERY_STUDIO_AUTOMATED_ENVIRONMENT,
  UPDATE_DELIVERY_STUDIO_REFERENCE_VIDEO,
  UPSERT_DELIVERY_STUDIO_PRESET,
} from '@/delivery/studio/delivery-studio.graphql';
import {
  type StudioPresetDTO,
  type StudioReferenceVideoDTO,
  studioMediaUrl,
} from '@/delivery/studio/delivery-studio.types';
import { uploadStudioMultipart } from '@/delivery/studio/studio-upload';
import { DeliveryStudioVideoTrimmerModal } from '@/delivery/studio/DeliveryStudioVideoTrimmerModal';

const StyledBackdrop = styled.div`
  align-items: center;
  backdrop-filter: blur(4px);
  background: ${themeCssVariables.background.transparent.strong};
  display: flex;
  inset: 0;
  justify-content: center;
  padding: ${themeCssVariables.spacing[4]};
  position: fixed;
  z-index: 1200;
`;

const StyledModal = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.md};
  box-shadow: ${themeCssVariables.boxShadow.strong};
  display: flex;
  flex-direction: column;
  max-height: 86vh;
  max-width: 820px;
  overflow: hidden;
  width: 100%;
`;

const StyledHeader = styled.div`
  align-items: center;
  border-bottom: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  justify-content: space-between;
  padding: 14px 18px;

  h3 {
    color: ${themeCssVariables.font.color.primary};
    font-size: 15px;
    font-weight: 600;
    margin: 0;
  }
`;

const StyledCloseButton = styled.button`
  background: transparent;
  border: none;
  border-radius: 6px;
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  font-size: 16px;
  padding: 4px 8px;

  &:hover {
    background: ${themeCssVariables.background.tertiary};
    color: ${themeCssVariables.font.color.primary};
  }
`;

const StyledToolbar = styled.div`
  align-items: center;
  border-bottom: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: space-between;
  padding: 10px 18px;
`;

const StyledFilterGroup = styled.div`
  align-items: center;
  display: flex;
  gap: 6px;
`;

const StyledFilterPill = styled.button`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 999px;
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  font-size: 12px;
  font-weight: 500;
  padding: 5px 12px;

  &[data-active='true'] {
    background: ${themeCssVariables.font.color.primary};
    border-color: ${themeCssVariables.font.color.primary};
    color: ${themeCssVariables.font.color.inverted};
  }
`;

const StyledSearchInput = styled.input`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.primary};
  font-size: 12px;
  min-width: 190px;
  padding: 6px 10px;
`;

const StyledAddButton = styled.button`
  background: ${themeCssVariables.background.tertiary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  padding: 6px 12px;

  &:hover {
    border-color: ${themeCssVariables.font.color.primary};
  }
`;

const StyledAddFileButton = styled.label`
  align-items: center;
  background: ${themeCssVariables.background.tertiary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  display: inline-flex;
  font-size: 12px;
  font-weight: 600;
  gap: 5px;
  padding: 6px 12px;

  &:hover {
    border-color: ${themeCssVariables.font.color.primary};
  }

  input {
    display: none;
  }
`;

const StyledBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow-y: auto;
  padding: 16px 18px;
`;

const StyledCreatePanel = styled.form`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;

  label {
    color: ${themeCssVariables.font.color.secondary};
    display: flex;
    flex-direction: column;
    font-size: 12px;
    font-weight: 500;
    gap: 4px;
  }

  input[type='text'],
  textarea {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: 6px;
    color: ${themeCssVariables.font.color.primary};
    font-family: inherit;
    font-size: 13px;
    padding: 7px 10px;
  }

  textarea {
    min-height: 64px;
    resize: vertical;
  }
`;

const StyledCreateRow = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  justify-content: space-between;
`;

const StyledFilePickerRow = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
`;

const StyledFileButton = styled.label`
  align-items: center;
  background: ${themeCssVariables.background.primary};
  border: 1px dashed ${themeCssVariables.border.color.strong};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  display: inline-flex !important;
  flex-direction: row !important;
  font-size: 12px;
  font-weight: 500;
  gap: 6px;
  padding: 7px 12px;
  transition: border-color 120ms ease;

  &:hover {
    border-color: ${themeCssVariables.font.color.primary};
  }

  input {
    display: none;
  }
`;

const StyledPreviewThumb = styled.img`
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 6px;
  height: 40px;
  object-fit: cover;
  width: 40px;
`;

const StyledClearFileButton = styled.button`
  background: transparent;
  border: none;
  color: ${themeCssVariables.font.color.tertiary};
  cursor: pointer;
  font-size: 11px;
  padding: 2px 4px;

  &:hover {
    color: ${themeCssVariables.color.red};
  }
`;

const StyledPrimaryButton = styled.button`
  background: ${themeCssVariables.font.color.primary};
  border: none;
  border-radius: 8px;
  color: ${themeCssVariables.font.color.inverted};
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  padding: 8px 14px;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
`;

const StyledGrid = styled.div`
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(auto-fill, minmax(176px, 1fr));
`;

const StyledCard = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1.5px solid ${themeCssVariables.border.color.light};
  border-radius: 10px;
  color: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 0;
  text-align: left;
  transition: border-color 120ms ease, transform 120ms ease;

  &:hover {
    border-color: ${themeCssVariables.border.color.strong};
    transform: translateY(-1px);
  }

  &[data-selected='true'] {
    border-color: ${themeCssVariables.color.blue};
    box-shadow: 0 0 0 2px ${themeCssVariables.color.transparent.blue2};
  }
`;

const StyledVisualBox = styled.div`
  align-items: center;
  aspect-ratio: 4 / 3;
  background: ${themeCssVariables.background.tertiary};
  display: flex;
  justify-content: center;
  overflow: hidden;
  position: relative;
  width: 100%;

  img,
  video {
    height: 100%;
    object-fit: cover;
    width: 100%;
  }
`;

const StyledCardPhotoButton = styled.label`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 6px;
  bottom: 6px;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  font-size: 10px;
  font-weight: 600;
  opacity: 0.92;
  padding: 3px 7px;
  position: absolute;
  right: 6px;
  z-index: 2;

  &:hover {
    border-color: ${themeCssVariables.font.color.primary};
    opacity: 1;
  }

  input {
    display: none;
  }
`;

const StyledVideoBox = styled.div`
  align-items: center;
  aspect-ratio: 9 / 14;
  background: ${themeCssVariables.background.tertiary};
  display: flex;
  justify-content: center;
  overflow: hidden;
  position: relative;
  width: 100%;

  img,
  video {
    height: 100%;
    object-fit: cover;
    width: 100%;
  }
`;

const StyledGlyph = styled.div`
  color: ${themeCssVariables.font.color.secondary};
  font-size: 22px;
  font-weight: 600;
  letter-spacing: 0.04em;
  opacity: 0.85;
`;

const StyledVideoOverlayTop = styled.div`
  align-items: center;
  display: flex;
  gap: 5px;
  position: absolute;
  right: 6px;
  top: 6px;
  z-index: 3;
`;

const StyledMiniPlayButton = styled.button`
  align-items: center;
  backdrop-filter: blur(4px);
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 999px;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  display: inline-flex;
  font-size: 10px;
  font-weight: 700;
  height: 24px;
  justify-content: center;
  min-width: 24px;
  opacity: 0.92;
  padding: 0 7px;
  transition: opacity 120ms ease, transform 120ms ease;

  &:hover {
    border-color: ${themeCssVariables.font.color.primary};
    opacity: 1;
    transform: scale(1.04);
  }
`;

const StyledVideoBottomOverlay = styled.div`
  align-items: center;
  bottom: 6px;
  display: flex;
  gap: 6px;
  justify-content: space-between;
  left: 6px;
  pointer-events: none;
  position: absolute;
  right: 6px;
  z-index: 2;
`;

const StyledUsagePill = styled.span`
  backdrop-filter: blur(4px);
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 6px;
  color: ${themeCssVariables.font.color.secondary};
  font-size: 10px;
  font-weight: 600;
  line-height: 1.2;
  opacity: 0.92;
  padding: 2px 6px;

  &[data-used='true'] {
    color: ${themeCssVariables.font.color.primary};
  }
`;

const StyledDurationPill = styled.span`
  backdrop-filter: blur(4px);
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 6px;
  color: ${themeCssVariables.font.color.primary};
  font-size: 10px;
  font-weight: 600;
  line-height: 1.2;
  margin-left: auto;
  opacity: 0.92;
  padding: 2px 6px;
`;

const StyledCardMeta = styled.div`
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 10px;

  strong {
    color: ${themeCssVariables.font.color.primary};
    font-size: 13px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  span {
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    color: ${themeCssVariables.font.color.secondary};
    display: -webkit-box;
    font-size: 11px;
    line-height: 1.35;
    overflow: hidden;
  }
`;

const StyledScopeTag = styled.small`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: 10px;
  margin-top: 2px;
`;

const StyledCardActionsRow = styled.div`
  align-items: center;
  border-top: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  gap: 6px;
  margin-top: 6px;
  padding-top: 6px;
`;

const StyledCardActionBtn = styled.button`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 6px;
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  flex: 1;
  font-size: 11px;
  font-weight: 600;
  padding: 4px 6px;
  transition: border-color 120ms ease, color 120ms ease, background 120ms ease;

  &:hover:not(:disabled) {
    border-color: ${themeCssVariables.font.color.primary};
    color: ${themeCssVariables.font.color.primary};
  }

  &[data-primary='true'] {
    border-color: ${themeCssVariables.color.blue};
    color: ${themeCssVariables.color.blue};
  }

  &[data-danger='true'] {
    color: ${themeCssVariables.color.red};

    &:hover:not(:disabled) {
      background: ${themeCssVariables.color.transparent.red1};
      border-color: ${themeCssVariables.color.red};
      color: ${themeCssVariables.color.red};
    }
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
`;

const StyledPreviewBackdrop = styled.div`
  align-items: center;
  background: ${themeCssVariables.background.overlayPrimary};
  display: flex;
  inset: 0;
  justify-content: center;
  padding: ${themeCssVariables.spacing[4]};
  position: fixed;
  z-index: 1300;
`;

const StyledPreviewDialog = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: ${themeCssVariables.border.radius.md};
  box-shadow: ${themeCssVariables.boxShadow.strong};
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(220px, 1fr);
  max-height: 90vh;
  max-width: 980px;
  overflow: hidden;
  width: 100%;

  @media (max-width: 720px) {
    grid-template-columns: 1fr;
    overflow-y: auto;
  }
`;

const StyledPreviewMedia = styled.div`
  align-items: center;
  background: ${themeCssVariables.background.tertiary};
  display: flex;
  justify-content: center;
  min-height: 320px;
  position: relative;

  img {
    display: block;
    max-height: 90vh;
    max-width: 100%;
    object-fit: contain;
  }
`;

const StyledPreviewGlyph = styled.div`
  color: ${themeCssVariables.font.color.tertiary};
  font-size: 48px;
  font-weight: 600;
`;

const StyledPreviewNavButton = styled.button`
  align-items: center;
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 50%;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  display: flex;
  font-size: 16px;
  height: 32px;
  justify-content: center;
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 32px;

  &[data-side='left'] {
    left: 10px;
  }

  &[data-side='right'] {
    right: 10px;
  }

  &:disabled {
    cursor: default;
    opacity: 0.35;
  }
`;

const StyledPreviewInfo = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  overflow-y: auto;
  padding: 18px;

  h4 {
    color: ${themeCssVariables.font.color.primary};
    font-size: 16px;
    font-weight: 600;
    margin: 0;
  }
`;

const StyledPreviewSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;

  span {
    color: ${themeCssVariables.font.color.tertiary};
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
  }

  p {
    color: ${themeCssVariables.font.color.secondary};
    font-size: 12px;
    line-height: 1.5;
    margin: 0;
    white-space: pre-wrap;
  }
`;

const StyledPreviewActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: auto;
  padding-top: 8px;
`;

const StyledPreviewPrimaryButton = styled.button`
  background: ${themeCssVariables.color.blue};
  border: 1px solid ${themeCssVariables.color.blue};
  border-radius: 6px;
  color: ${themeCssVariables.font.color.inverted};
  cursor: pointer;
  flex: 1 1 100%;
  font-size: 13px;
  font-weight: 600;
  padding: 8px 12px;
`;

const StyledError = styled.div`
  background: ${themeCssVariables.color.transparent.red1};
  border: 1px solid ${themeCssVariables.color.red};
  border-radius: 8px;
  color: ${themeCssVariables.color.red};
  font-size: 12px;
  padding: 8px 10px;
`;

const StyledEmpty = styled.div`
  color: ${themeCssVariables.font.color.secondary};
  font-size: 13px;
  padding: 36px 12px;
  text-align: center;
`;

export type StudioLibraryMode = 'AVATAR' | 'ENVIRONMENT' | 'REFERENCE_VIDEO';

type DeliveryStudioLibraryModalProps = {
  mode: StudioLibraryMode;
  companyId: string | null;
  projectId: string | null;
  selectedId: string | null;
  presets: StudioPresetDTO[];
  referenceVideos: StudioReferenceVideoDTO[];
  onSelectPreset: (preset: StudioPresetDTO) => void;
  onSelectReferenceVideo: (video: StudioReferenceVideoDTO) => void;
  onDeletedPreset?: (presetId: string) => void;
  onDeletedReferenceVideo?: (videoId: string) => void;
  onCreated: () => Promise<void> | void;
  onClose: () => void;
};

const titleForMode = (mode: StudioLibraryMode) => {
  if (mode === 'AVATAR') return 'Avatar Library';
  if (mode === 'ENVIRONMENT') return 'Environment Library';
  return 'Reference Video Library';
};

export const DeliveryStudioLibraryModal = ({
  mode,
  companyId,
  projectId,
  selectedId,
  presets,
  referenceVideos,
  onSelectPreset,
  onSelectReferenceVideo,
  onDeletedPreset,
  onDeletedReferenceVideo,
  onCreated,
  onClose,
}: DeliveryStudioLibraryModalProps) => {
  const store = useStore();
  const [scope, setScope] = useState<'ALL' | 'CLIENT'>('ALL');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
  const [confirmDeletePresetId, setConfirmDeletePresetId] = useState<
    string | null
  >(null);
  const [deletingPresetId, setDeletingPresetId] = useState<string | null>(null);
  const [clearingPhotoPresetId, setClearingPhotoPresetId] = useState<
    string | null
  >(null);
  const [busy, setBusy] = useState(false);
  const [previewPresetId, setPreviewPresetId] = useState<string | null>(null);
  const [pendingTrimFile, setPendingTrimFile] = useState<File | null>(null);
  const [editingRefVideo, setEditingRefVideo] =
    useState<StudioReferenceVideoDTO | null>(null);
  const [editingMetaVideoId, setEditingMetaVideoId] = useState<string | null>(
    null,
  );
  const [videoTitleDraft, setVideoTitleDraft] = useState('');
  const [videoNotesDraft, setVideoNotesDraft] = useState('');
  const [savingVideoMeta, setSavingVideoMeta] = useState(false);
  const [confirmDeleteVideoId, setConfirmDeleteVideoId] = useState<
    string | null
  >(null);
  const [deletingVideoId, setDeletingVideoId] = useState<string | null>(null);
  const [playingVideoId, setPlayingVideoId] = useState<string | null>(null);
  const [videoMuted, setVideoMuted] = useState(true);
  const [uploadingPresetId, setUploadingPresetId] = useState<string | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  // Create / Edit form state (Avatars & Environments)
  const [name, setName] = useState('');
  const [prompt, setPrompt] = useState('');
  const [clientOnly, setClientOnly] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedFile || mode === 'REFERENCE_VIDEO') {
      setPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile, mode]);

  const [upsertPreset] = useMutation<{
    upsertDeliveryStudioPreset: StudioPresetDTO;
  }>(UPSERT_DELIVERY_STUDIO_PRESET);

  const [archivePreset] = useMutation<{
    archiveDeliveryStudioPreset: { archived: boolean; id: string };
  }>(ARCHIVE_DELIVERY_STUDIO_PRESET);

  const [clearPresetImage] = useMutation<{
    clearDeliveryStudioPresetImage: StudioPresetDTO;
  }>(CLEAR_DELIVERY_STUDIO_PRESET_IMAGE);

  const [archiveReferenceVideo] = useMutation<{
    archiveDeliveryStudioReferenceVideo: { archived: boolean; id: string };
  }>(ARCHIVE_DELIVERY_STUDIO_REFERENCE_VIDEO);

  const [updateReferenceVideo] = useMutation<{
    updateDeliveryStudioReferenceVideo: StudioReferenceVideoDTO;
  }>(UPDATE_DELIVERY_STUDIO_REFERENCE_VIDEO);

  const [createAutomatedAvatar] = useMutation<{
    createDeliveryStudioAutomatedAvatar: {
      preset: StudioPresetDTO;
      stepsCompleted: number;
      totalCreditsUsed: number;
    };
  }>(CREATE_DELIVERY_STUDIO_AUTOMATED_AVATAR);

  const [createAutomatedEnvironment] = useMutation<{
    createDeliveryStudioAutomatedEnvironment: {
      preset: StudioPresetDTO;
      analysis: {
        environmentPrompt: string;
        description: string;
        hasPeople: boolean;
        peopleSummary: string;
      };
      cleanedPeople: boolean;
      creditsUsed: number;
    };
  }>(CREATE_DELIVERY_STUDIO_AUTOMATED_ENVIRONMENT);

  // Automated AI Creator state (Milestone 6)
  const [autoCreateOpen, setAutoCreateOpen] = useState(false);
  const [autoName, setAutoName] = useState('');
  const [autoCategory, setAutoCategory] = useState('');
  const [autoClientOnly, setAutoClientOnly] = useState(false);
  const [autoRefDataUrl, setAutoRefDataUrl] = useState<string | null>(null);
  const [autoRefFileName, setAutoRefFileName] = useState<string | null>(null);
  const [autoAvatarSteps, setAutoAvatarSteps] = useState<string[]>([
    'Generate a brand-new, completely distinct editorial fashion model inspired only by the overall pose, lighting, and camera framing of the reference photo. Change the facial structure, eyes, nose, jawline, hairstyle, skin tone nuances, and styling so the person is a 100% original individual with natural photorealistic skin texture.',
    'Refine the model into a crisp, ultra-clean commercial lookbook full-body/3-quarter portrait wearing neutral minimalist studio basics against an uncluttered soft backdrop, maintaining consistent natural face & proportions ready for virtual try-on.',
  ]);
  const [autoEnvRemovePeople, setAutoEnvRemovePeople] = useState(true);
  const [autoEnvCustomNotes, setAutoEnvCustomNotes] = useState('');
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoResultNote, setAutoResultNote] = useState<string | null>(null);

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Could not read selected file.'));
      reader.readAsDataURL(file);
    });

  const handleRunAutoAvatar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!autoName.trim()) {
      setError('Give your new AI avatar a name first.');
      return;
    }
    if (!autoRefDataUrl) {
      setError('Upload a reference photo to start the automated avatar pipeline.');
      return;
    }
    const cleanSteps = autoAvatarSteps
      .map((s) => s.trim())
      .filter((s) => s.length >= 4);
    if (cleanSteps.length === 0) {
      setError('Add at least one transformation step prompt.');
      return;
    }
    setError(null);
    setAutoResultNote(null);
    setAutoBusy(true);
    try {
      const res = await createAutomatedAvatar({
        variables: {
          input: {
            companyId: autoClientOnly && companyId ? companyId : null,
            projectId: autoClientOnly && projectId ? projectId : null,
            name: autoName.trim(),
            category: autoCategory.trim() || 'AI Created',
            referenceImageDataUrl: autoRefDataUrl,
            steps: cleanSteps.map((promptText) => ({ prompt: promptText })),
            aspectRatio: '9:16',
          },
        },
      });
      const result = res.data?.createDeliveryStudioAutomatedAvatar;
      await onCreated();
      if (result?.preset) {
        onSelectPreset(result.preset);
      }
      setAutoResultNote(
        `Created "${autoName.trim()}" across ${result?.stepsCompleted ?? cleanSteps.length} AI steps and saved to your Avatar Library!`,
      );
      setAutoName('');
      setAutoRefDataUrl(null);
      setAutoRefFileName(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Automated avatar pipeline failed. Please try again.',
      );
    } finally {
      setAutoBusy(false);
    }
  };

  const handleRunAutoEnvironment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!autoName.trim()) {
      setError('Give your new environment a name first.');
      return;
    }
    if (!autoRefDataUrl) {
      setError('Upload a location/place photo first.');
      return;
    }
    setError(null);
    setAutoResultNote(null);
    setAutoBusy(true);
    try {
      const res = await createAutomatedEnvironment({
        variables: {
          input: {
            companyId: autoClientOnly && companyId ? companyId : null,
            projectId: autoClientOnly && projectId ? projectId : null,
            name: autoName.trim(),
            category: autoCategory.trim() || undefined,
            referenceImageDataUrl: autoRefDataUrl,
            removePeople: autoEnvRemovePeople,
            customNotes: autoEnvCustomNotes.trim() || undefined,
            aspectRatio: '9:16',
          },
        },
      });
      const result = res.data?.createDeliveryStudioAutomatedEnvironment;
      await onCreated();
      if (result?.preset) {
        onSelectPreset(result.preset);
      }
      setAutoResultNote(
        result?.cleanedPeople
          ? `Analyzed scene with Gemini, automatically removed people (${result.analysis.peopleSummary}), and saved clean backdrop "${autoName.trim()}"!`
          : `Analyzed scene with Gemini (no people detected) and saved "${autoName.trim()}" to your Environment Library!`,
      );
      setAutoName('');
      setAutoRefDataUrl(null);
      setAutoRefFileName(null);
      setAutoEnvCustomNotes('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Automated environment creation failed. Please try again.',
      );
    } finally {
      setAutoBusy(false);
    }
  };

  const resetPresetForm = () => {
    setEditingPresetId(null);
    setName('');
    setPrompt('');
    setClientOnly(false);
    setSelectedFile(null);
    setCreating(false);
    setError(null);
  };

  const openEditPreset = (preset: StudioPresetDTO) => {
    setEditingPresetId(preset.id);
    setName(preset.name);
    setPrompt(preset.masterPrompt || preset.description || '');
    setClientOnly(Boolean(preset.companyId));
    setSelectedFile(null);
    setCreating(true);
    setError(null);
  };

  const handleDeletePreset = async (presetId: string) => {
    setError(null);
    setDeletingPresetId(presetId);
    try {
      await archivePreset({ variables: { id: presetId } });
      setConfirmDeletePresetId(null);
      if (editingPresetId === presetId) {
        resetPresetForm();
      }
      await onCreated();
      onDeletedPreset?.(presetId);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Failed to delete ${mode === 'AVATAR' ? 'avatar' : 'environment'}.`,
      );
    } finally {
      setDeletingPresetId(null);
    }
  };

  const handleClearPresetPhoto = async (preset: StudioPresetDTO) => {
    setError(null);
    setClearingPhotoPresetId(preset.id);
    try {
      const res = await clearPresetImage({
        variables: { presetId: preset.id },
      });
      await onCreated();
      const updated = res.data?.clearDeliveryStudioPresetImage;
      if (updated?.id && preset.id === selectedId) {
        onSelectPreset(updated);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to remove reference photo.',
      );
    } finally {
      setClearingPhotoPresetId(null);
    }
  };

  const handleSaveReferenceVideoMeta = async (videoId: string) => {
    const cleanTitle = videoTitleDraft.trim();
    if (!cleanTitle) {
      setError('Reference video title cannot be empty.');
      return;
    }
    setError(null);
    setSavingVideoMeta(true);
    try {
      const res = await updateReferenceVideo({
        variables: {
          input: {
            id: videoId,
            title: cleanTitle,
            notes: videoNotesDraft.trim(),
          },
        },
      });
      await onCreated();
      const updated = res.data?.updateDeliveryStudioReferenceVideo;
      if (updated?.id && videoId === selectedId) {
        onSelectReferenceVideo(updated);
      }
      setEditingMetaVideoId(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to update reference video.',
      );
    } finally {
      setSavingVideoMeta(false);
    }
  };

  const handleDeleteReferenceVideo = async (videoId: string) => {
    setError(null);
    setDeletingVideoId(videoId);
    try {
      await archiveReferenceVideo({ variables: { id: videoId } });
      if (playingVideoId === videoId) {
        setPlayingVideoId(null);
      }
      setConfirmDeleteVideoId(null);
      await onCreated();
      onDeletedReferenceVideo?.(videoId);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to delete reference video.',
      );
    } finally {
      setDeletingVideoId(null);
    }
  };

  const handleUploadExistingPresetPhoto = async (
    preset: StudioPresetDTO,
    file: File,
  ) => {
    setError(null);
    setUploadingPresetId(preset.id);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const updated = await uploadStudioMultipart<StudioPresetDTO>({
        store,
        endpointPath: `/portal/delivery-studio/presets/${preset.id}/image/upload`,
        formData,
      });
      await onCreated();
      if (updated?.id && preset.id === selectedId) {
        onSelectPreset(updated);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to upload photo. Use PNG, JPG, or WebP up to 25 MB.',
      );
    } finally {
      setUploadingPresetId(null);
    }
  };

  const presetKind =
    mode === 'AVATAR' ? 'CASTING_PERSONA' : 'ENVIRONMENT';

  const filteredPresets = useMemo(() => {
    if (mode === 'REFERENCE_VIDEO') return [];
    const q = search.trim().toLowerCase();
    return presets
      .filter((p) => p.kind === presetKind)
      .filter((p) =>
        scope === 'CLIENT' && companyId ? p.companyId === companyId : true,
      )
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.masterPrompt.toLowerCase().includes(q)
        );
      });
  }, [mode, presets, presetKind, scope, companyId, search]);

  const presetNoun = mode === 'AVATAR' ? 'avatar' : 'environment';
  const previewIndex = filteredPresets.findIndex(
    (preset) => preset.id === previewPresetId,
  );
  const previewPreset =
    previewIndex >= 0 ? filteredPresets[previewIndex] : null;

  const showAdjacentPreview = (step: number) => {
    const next = filteredPresets[previewIndex + step];
    if (next) setPreviewPresetId(next.id);
  };

  // Subscribes to the keyboard only while the preview is open
  useEffect(() => {
    if (!previewPresetId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setPreviewPresetId(null);
        return;
      }
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const currentIndex = filteredPresets.findIndex(
        (preset) => preset.id === previewPresetId,
      );
      const next =
        filteredPresets[currentIndex + (event.key === 'ArrowLeft' ? -1 : 1)];
      if (next) setPreviewPresetId(next.id);
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [previewPresetId, filteredPresets]);

  const filteredVideos = useMemo(() => {
    if (mode !== 'REFERENCE_VIDEO') return [];
    const q = search.trim().toLowerCase();
    return referenceVideos
      .filter((v) =>
        scope === 'CLIENT' && companyId ? v.companyId === companyId : true,
      )
      .filter((v) => {
        if (!q) return true;
        return (
          v.title.toLowerCase().includes(q) ||
          v.notes.toLowerCase().includes(q) ||
          v.tags.some((t) => t.toLowerCase().includes(q))
        );
      });
  }, [mode, referenceVideos, scope, companyId, search]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'REFERENCE_VIDEO') {
      return;
    }

    const editingPreset = editingPresetId
      ? presets.find((p) => p.id === editingPresetId)
      : undefined;

    if (!name.trim()) {
      setError(`Give this ${mode === 'AVATAR' ? 'avatar' : 'environment'} a name.`);
      return;
    }
    if (!prompt.trim() && !selectedFile && !editingPreset?.thumbnailPath) {
      setError('Add a description or upload a reference photo.');
      return;
    }

    setBusy(true);
    try {
      const res = await upsertPreset({
        variables: {
          input: {
            ...(editingPresetId ? { id: editingPresetId } : {}),
            kind: presetKind,
            companyId: clientOnly && companyId ? companyId : null,
            projectId: clientOnly && projectId ? projectId : null,
            name: name.trim(),
            description: prompt.trim().slice(0, 140),
            masterPrompt:
              prompt.trim() ||
              `Match the visual appearance of the uploaded ${mode === 'AVATAR' ? 'avatar' : 'environment'} reference photo.`,
          },
        },
      });
      let savedPreset = res.data?.upsertDeliveryStudioPreset;
      if (savedPreset?.id && selectedFile) {
        const formData = new FormData();
        formData.append('file', selectedFile);
        savedPreset = await uploadStudioMultipart<StudioPresetDTO>({
          store,
          endpointPath: `/portal/delivery-studio/presets/${savedPreset.id}/image/upload`,
          formData,
        });
      }
      await onCreated();
      if (savedPreset) {
        onSelectPreset(savedPreset);
      }
      if (editingPresetId) {
        resetPresetForm();
      } else {
        onClose();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save to library.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <StyledBackdrop onClick={onClose}>
      <StyledModal onClick={(e) => e.stopPropagation()}>
        <StyledHeader>
          <h3>{titleForMode(mode)}</h3>
          <StyledCloseButton type="button" onClick={onClose} aria-label="Close">
            ×
          </StyledCloseButton>
        </StyledHeader>

        <StyledToolbar>
          <StyledFilterGroup>
            <StyledFilterPill
              type="button"
              data-active={scope === 'ALL'}
              onClick={() => setScope('ALL')}
            >
              All library
            </StyledFilterPill>
            {companyId && (
              <StyledFilterPill
                type="button"
                data-active={scope === 'CLIENT'}
                onClick={() => setScope('CLIENT')}
              >
                This client
              </StyledFilterPill>
            )}
            <StyledSearchInput
              type="text"
              placeholder="Search…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </StyledFilterGroup>

          {mode === 'REFERENCE_VIDEO' ? (
            <StyledAddFileButton>
              + Upload video
              <input
                type="file"
                accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  if (file) {
                    setError(null);
                    setPendingTrimFile(file);
                  }
                  e.target.value = '';
                }}
              />
            </StyledAddFileButton>
          ) : (
            <div style={{ display: 'flex', gap: 6 }}>
              <StyledAddButton
                type="button"
                style={{
                  borderColor: autoCreateOpen
                    ? themeCssVariables.color.blue
                    : undefined,
                  color: autoCreateOpen
                    ? themeCssVariables.color.blue
                    : undefined,
                }}
                onClick={() => {
                  setCreating(false);
                  setAutoCreateOpen((prev) => !prev);
                  setError(null);
                  setAutoResultNote(null);
                }}
              >
                {autoCreateOpen
                  ? 'Close AI Creator'
                  : mode === 'AVATAR'
                    ? '✨ Auto-Create Avatar'
                    : '✨ Auto-Create Environment'}
              </StyledAddButton>
              <StyledAddButton
                type="button"
                onClick={() => {
                  setAutoCreateOpen(false);
                  if (creating) {
                    resetPresetForm();
                  } else {
                    setEditingPresetId(null);
                    setName('');
                    setPrompt('');
                    setClientOnly(false);
                    setSelectedFile(null);
                    setCreating(true);
                    setError(null);
                  }
                }}
              >
                {creating
                  ? 'Cancel'
                  : `+ Add ${mode === 'AVATAR' ? 'avatar' : 'environment'}`}
              </StyledAddButton>
            </div>
          )}
        </StyledToolbar>

        <StyledBody>
          {error && <StyledError>{error}</StyledError>}
          {autoResultNote && (
            <div
              style={{
                background: themeCssVariables.color.transparent.green2,
                border: `1px solid ${themeCssVariables.color.green}`,
                borderRadius: 8,
                color: themeCssVariables.color.green,
                fontSize: 12,
                padding: '8px 12px',
              }}
            >
              {autoResultNote}
            </div>
          )}

          {autoCreateOpen && mode === 'AVATAR' && (
            <StyledCreatePanel onSubmit={(e) => void handleRunAutoAvatar(e)}>
              <div
                style={{
                  alignItems: 'center',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <strong style={{ fontSize: 13 }}>
                    ✨ Automated Avatar Creator (Multi-Step AI Pipeline)
                  </strong>
                  <div
                    style={{
                      color: themeCssVariables.font.color.tertiary,
                      fontSize: 11,
                      marginTop: 2,
                    }}
                  >
                    Upload any reference photo and run sequential AI steps (default
                    2 steps) so the final saved avatar is 100% original and distinct.
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gap: 8,
                  gridTemplateColumns: '1fr 180px',
                }}
              >
                <label>
                  New Avatar Name
                  <input
                    type="text"
                    placeholder="e.g. Nordic Streetwear Model"
                    value={autoName}
                    onChange={(e) => setAutoName(e.target.value)}
                  />
                </label>
                <label>
                  Category
                  <input
                    type="text"
                    placeholder="e.g. Editorial"
                    value={autoCategory}
                    onChange={(e) => setAutoCategory(e.target.value)}
                  />
                </label>
              </div>

              <StyledFilePickerRow>
                {autoRefDataUrl && (
                  <StyledPreviewThumb src={autoRefDataUrl} alt="Avatar seed" />
                )}
                <StyledFileButton>
                  {autoRefFileName
                    ? `Reference: ${autoRefFileName}`
                    : '+ Upload reference photo'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      try {
                        const url = await readFileAsDataUrl(file);
                        setAutoRefDataUrl(url);
                        setAutoRefFileName(file.name);
                      } catch {
                        setError('Failed to read selected image.');
                      }
                    }}
                  />
                </StyledFileButton>
                {autoRefDataUrl && (
                  <StyledClearFileButton
                    type="button"
                    onClick={() => {
                      setAutoRefDataUrl(null);
                      setAutoRefFileName(null);
                    }}
                  >
                    Clear
                  </StyledClearFileButton>
                )}
              </StyledFilePickerRow>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div
                  style={{
                    alignItems: 'center',
                    display: 'flex',
                    justifyContent: 'space-between',
                  }}
                >
                  <span
                    style={{
                      color: themeCssVariables.font.color.secondary,
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    Pipeline Steps ({autoAvatarSteps.length} / 5)
                  </span>
                  {autoAvatarSteps.length < 5 && (
                    <StyledAddButton
                      type="button"
                      style={{ fontSize: 11, padding: '3px 9px' }}
                      onClick={() =>
                        setAutoAvatarSteps((prev) => [
                          ...prev,
                          'Refine lighting, natural skin details, and neutral clean studio look.',
                        ])
                      }
                    >
                      + Add Step
                    </StyledAddButton>
                  )}
                </div>

                {autoAvatarSteps.map((stepText, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div
                      style={{
                        alignItems: 'center',
                        display: 'flex',
                        justifyContent: 'space-between',
                      }}
                    >
                      <span
                        style={{
                          color: themeCssVariables.font.color.tertiary,
                          fontSize: 11,
                          fontWeight: 600,
                        }}
                      >
                        Step {idx + 1} Prompt
                      </span>
                      {autoAvatarSteps.length > 1 && (
                        <StyledClearFileButton
                          type="button"
                          onClick={() =>
                            setAutoAvatarSteps((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                        >
                          Remove step
                        </StyledClearFileButton>
                      )}
                    </div>
                    <textarea
                      value={stepText}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAutoAvatarSteps((prev) =>
                          prev.map((item, i) => (i === idx ? val : item)),
                        );
                      }}
                    />
                  </div>
                ))}
              </div>

              <StyledCreateRow>
                {companyId ? (
                  <label
                    style={{
                      alignItems: 'center',
                      display: 'inline-flex',
                      flexDirection: 'row',
                      gap: 6,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={autoClientOnly}
                      onChange={(e) => setAutoClientOnly(e.target.checked)}
                    />
                    Save for this client only
                  </label>
                ) : (
                  <span />
                )}
                <StyledPrimaryButton type="submit" disabled={autoBusy}>
                  {autoBusy
                    ? `Running ${autoAvatarSteps.length}-step AI pipeline…`
                    : `Run ${autoAvatarSteps.length}-Step Avatar Pipeline & Save`}
                </StyledPrimaryButton>
              </StyledCreateRow>
            </StyledCreatePanel>
          )}

          {autoCreateOpen && mode === 'ENVIRONMENT' && (
            <StyledCreatePanel
              onSubmit={(e) => void handleRunAutoEnvironment(e)}
            >
              <div>
                <strong style={{ fontSize: 13 }}>
                  ✨ Automated Environment Creator (Gemini Scene Analysis + People
                  Cleanup)
                </strong>
                <div
                  style={{
                    color: themeCssVariables.font.color.tertiary,
                    fontSize: 11,
                    marginTop: 2,
                  }}
                >
                  Upload any place photo — Gemini breaks down architecture &amp;
                  lighting, detects any people, automatically cleans them out,
                  and saves a spotless backdrop + prompt to your library.
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gap: 8,
                  gridTemplateColumns: '1fr 180px',
                }}
              >
                <label>
                  Environment Name
                  <input
                    type="text"
                    placeholder="e.g. Sunlit Paris Limestone Corner"
                    value={autoName}
                    onChange={(e) => setAutoName(e.target.value)}
                  />
                </label>
                <label>
                  Category (optional)
                  <input
                    type="text"
                    placeholder="Auto-detected by AI"
                    value={autoCategory}
                    onChange={(e) => setAutoCategory(e.target.value)}
                  />
                </label>
              </div>

              <StyledFilePickerRow>
                {autoRefDataUrl && (
                  <StyledPreviewThumb
                    src={autoRefDataUrl}
                    alt="Environment source"
                  />
                )}
                <StyledFileButton>
                  {autoRefFileName
                    ? `Location photo: ${autoRefFileName}`
                    : '+ Upload location / place photo'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      try {
                        const url = await readFileAsDataUrl(file);
                        setAutoRefDataUrl(url);
                        setAutoRefFileName(file.name);
                      } catch {
                        setError('Failed to read selected image.');
                      }
                    }}
                  />
                </StyledFileButton>
                {autoRefDataUrl && (
                  <StyledClearFileButton
                    type="button"
                    onClick={() => {
                      setAutoRefDataUrl(null);
                      setAutoRefFileName(null);
                    }}
                  >
                    Clear
                  </StyledClearFileButton>
                )}
              </StyledFilePickerRow>

              <label>
                Optional Direction (e.g. keep warm afternoon shadows, preserve
                concrete texture)
                <input
                  type="text"
                  placeholder="Optional cleanup or lighting instruction…"
                  value={autoEnvCustomNotes}
                  onChange={(e) => setAutoEnvCustomNotes(e.target.value)}
                />
              </label>

              <StyledCreateRow>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label
                    style={{
                      alignItems: 'center',
                      display: 'inline-flex',
                      flexDirection: 'row',
                      gap: 6,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={autoEnvRemovePeople}
                      onChange={(e) => setAutoEnvRemovePeople(e.target.checked)}
                    />
                    Auto-detect &amp; remove all people from the scene
                  </label>
                  {companyId && (
                    <label
                      style={{
                        alignItems: 'center',
                        display: 'inline-flex',
                        flexDirection: 'row',
                        gap: 6,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={autoClientOnly}
                        onChange={(e) => setAutoClientOnly(e.target.checked)}
                      />
                      Save for this client only
                    </label>
                  )}
                </div>
                <StyledPrimaryButton type="submit" disabled={autoBusy}>
                  {autoBusy
                    ? 'Analyzing & Cleaning Scene…'
                    : 'Analyze, Clean People & Save'}
                </StyledPrimaryButton>
              </StyledCreateRow>
            </StyledCreatePanel>
          )}

          {creating && mode !== 'REFERENCE_VIDEO' && (
            <StyledCreatePanel onSubmit={(e) => void handleCreateSubmit(e)}>
              <div
                style={{
                  alignItems: 'center',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <strong style={{ fontSize: 13 }}>
                  {editingPresetId
                    ? `Edit ${mode === 'AVATAR' ? 'Avatar' : 'Environment'}`
                    : `New ${mode === 'AVATAR' ? 'Avatar' : 'Environment'}`}
                </strong>
                {editingPresetId && (
                  <StyledClearFileButton type="button" onClick={resetPresetForm}>
                    Cancel edit
                  </StyledClearFileButton>
                )}
              </div>
              <label>
                Name
                <input
                  type="text"
                  placeholder={
                    mode === 'AVATAR'
                      ? 'e.g. Minimalist Tokyo Streetwear Model'
                      : 'e.g. Sunlit Concrete Loft'
                  }
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>

              <label>
                Visual description (optional if uploading a photo)
                <textarea
                  placeholder={
                    mode === 'AVATAR'
                      ? 'Age, styling, hair, pose vibe, natural skin texture…'
                      : 'Location, lighting, background textures, mood…'
                  }
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                />
              </label>

              <StyledCreateRow>
                <StyledFilePickerRow>
                  {previewUrl && (
                    <StyledPreviewThumb src={previewUrl} alt="Selected preview" />
                  )}
                  <StyledFileButton>
                    {selectedFile
                      ? `Photo: ${selectedFile.name}`
                      : editingPresetId
                        ? 'Replace photo (optional)'
                        : mode === 'AVATAR'
                          ? '+ Upload avatar picture'
                          : '+ Upload environment photo'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => {
                        setSelectedFile(e.target.files?.[0] ?? null);
                        e.target.value = '';
                      }}
                    />
                  </StyledFileButton>
                  {selectedFile && (
                    <StyledClearFileButton
                      type="button"
                      onClick={() => setSelectedFile(null)}
                    >
                      Remove
                    </StyledClearFileButton>
                  )}
                </StyledFilePickerRow>

                <div style={{ alignItems: 'center', display: 'flex', gap: 10 }}>
                  {companyId && (
                    <label
                      style={{
                        alignItems: 'center',
                        flexDirection: 'row',
                        gap: 6,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={clientOnly}
                        onChange={(e) => setClientOnly(e.target.checked)}
                      />
                      This client only
                    </label>
                  )}
                  <StyledPrimaryButton type="submit" disabled={busy}>
                    {busy
                      ? 'Saving…'
                      : editingPresetId
                        ? 'Save Changes'
                        : 'Save & Select'}
                  </StyledPrimaryButton>
                </div>
              </StyledCreateRow>
            </StyledCreatePanel>
          )}

          {mode !== 'REFERENCE_VIDEO' ? (
            filteredPresets.length === 0 ? (
              <StyledEmpty>
                No {mode === 'AVATAR' ? 'avatars' : 'environments'} found. Click
                &ldquo;+ Add&rdquo; above to create one.
              </StyledEmpty>
            ) : (
              <StyledGrid>
                {filteredPresets.map((preset) => {
                  const isUploadingThis = uploadingPresetId === preset.id;
                  const isClearingPhoto = clearingPhotoPresetId === preset.id;
                  const isDeletingThis = deletingPresetId === preset.id;
                  return (
                    <StyledCard
                      key={preset.id}
                      role="button"
                      tabIndex={0}
                      data-selected={preset.id === selectedId}
                      title="Click to view"
                      onClick={() => setPreviewPresetId(preset.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setPreviewPresetId(preset.id);
                        }
                      }}
                    >
                      <StyledVisualBox>
                        {preset.thumbnailPath ? (
                          <img
                            src={studioMediaUrl(preset.thumbnailPath)}
                            alt={preset.name}
                          />
                        ) : (
                          <StyledGlyph>
                            {preset.name
                              .split(/\s+/)
                              .slice(0, 2)
                              .map((w) => w[0]?.toUpperCase() ?? '')
                              .join('')}
                          </StyledGlyph>
                        )}
                        {preset.thumbnailPath && (
                          <StyledMiniPlayButton
                            type="button"
                            disabled={isClearingPhoto}
                            title="Remove reference photo"
                            aria-label="Remove reference photo"
                            style={{
                              left: 6,
                              position: 'absolute',
                              top: 6,
                              zIndex: 3,
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleClearPresetPhoto(preset);
                            }}
                          >
                            {isClearingPhoto ? '…' : '×'}
                          </StyledMiniPlayButton>
                        )}
                        <StyledCardPhotoButton
                          onClick={(e) => e.stopPropagation()}
                          title={
                            preset.thumbnailPath
                              ? 'Change reference photo'
                              : 'Add reference photo'
                          }
                        >
                          {isUploadingThis
                            ? 'Uploading…'
                            : preset.thumbnailPath
                              ? 'Change photo'
                              : '+ Photo'}
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            disabled={isUploadingThis}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                void handleUploadExistingPresetPhoto(
                                  preset,
                                  file,
                                );
                              }
                              e.target.value = '';
                            }}
                          />
                        </StyledCardPhotoButton>
                      </StyledVisualBox>
                      <StyledCardMeta>
                        <strong>{preset.name}</strong>
                        <span>{preset.description || preset.masterPrompt}</span>
                        <StyledScopeTag>
                          {preset.companyId ? 'Client' : 'Shared agency'}
                        </StyledScopeTag>
                        <StyledCardActionsRow
                          onClick={(e) => e.stopPropagation()}
                        >
                          {confirmDeletePresetId === preset.id ? (
                            <>
                              <StyledCardActionBtn
                                type="button"
                                data-danger="true"
                                disabled={isDeletingThis}
                                onClick={() =>
                                  void handleDeletePreset(preset.id)
                                }
                              >
                                {isDeletingThis ? 'Deleting…' : 'Confirm'}
                              </StyledCardActionBtn>
                              <StyledCardActionBtn
                                type="button"
                                disabled={isDeletingThis}
                                onClick={() => setConfirmDeletePresetId(null)}
                              >
                                Cancel
                              </StyledCardActionBtn>
                            </>
                          ) : (
                            <>
                              <StyledCardActionBtn
                                type="button"
                                data-primary="true"
                                title={`Use this ${presetNoun}`}
                                onClick={() => {
                                  onSelectPreset(preset);
                                  onClose();
                                }}
                              >
                                Use
                              </StyledCardActionBtn>
                              <StyledCardActionBtn
                                type="button"
                                title="Edit name, description, or scope"
                                onClick={() => openEditPreset(preset)}
                              >
                                Edit
                              </StyledCardActionBtn>
                              <StyledCardActionBtn
                                type="button"
                                data-danger="true"
                                title="Archive and remove from library"
                                onClick={() =>
                                  setConfirmDeletePresetId(preset.id)
                                }
                              >
                                Delete
                              </StyledCardActionBtn>
                            </>
                          )}
                        </StyledCardActionsRow>
                      </StyledCardMeta>
                    </StyledCard>
                  );
                })}
              </StyledGrid>
            )
          ) : filteredVideos.length === 0 ? (
            <StyledEmpty>
              No reference videos yet. Click &ldquo;+ Upload video&rdquo; above
              to add your first reference video.
            </StyledEmpty>
          ) : (
            <StyledGrid>
              {filteredVideos.map((vid) => {
                const isPlayingCard = playingVideoId === vid.id;
                const isEditingMeta = editingMetaVideoId === vid.id;
                const totalUses = vid.usageCount ?? 0;
                const clientUses = vid.clientUsageCount ?? 0;
                const usageLabel =
                  totalUses > 0 ? `Used ${totalUses}×` : '0× used';
                const usageTooltip =
                  companyId && totalUses > 0
                    ? `Used ${totalUses} time${totalUses === 1 ? '' : 's'} total (${clientUses}× for this client)`
                    : `Used ${totalUses} time${totalUses === 1 ? '' : 's'} to generate AI videos`;

                return (
                  <StyledCard
                    key={vid.id}
                    role="button"
                    tabIndex={0}
                    data-selected={vid.id === selectedId}
                    onClick={() => {
                      if (isEditingMeta) return;
                      onSelectReferenceVideo(vid);
                      onClose();
                    }}
                    onKeyDown={(e) => {
                      if (isEditingMeta) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectReferenceVideo(vid);
                        onClose();
                      }
                    }}
                  >
                    <StyledVideoBox>
                      {isPlayingCard ? (
                        <video
                          key={`play-${vid.id}`}
                          src={studioMediaUrl(vid.streamPath)}
                          autoPlay
                          loop
                          muted={videoMuted}
                          playsInline
                        />
                      ) : vid.thumbnailPath ? (
                        <img
                          src={studioMediaUrl(vid.thumbnailPath)}
                          alt={vid.title}
                        />
                      ) : (
                        <video
                          src={studioMediaUrl(vid.streamPath)}
                          muted
                          playsInline
                          preload="metadata"
                        />
                      )}

                      <StyledVideoOverlayTop
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isPlayingCard && (
                          <StyledMiniPlayButton
                            type="button"
                            title={videoMuted ? 'Unmute preview' : 'Mute preview'}
                            aria-label={
                              videoMuted ? 'Unmute preview' : 'Mute preview'
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              setVideoMuted((prev) => !prev);
                            }}
                          >
                            {videoMuted ? '🔇' : '🔊'}
                          </StyledMiniPlayButton>
                        )}
                        <StyledMiniPlayButton
                          type="button"
                          title={
                            isPlayingCard ? 'Pause preview' : 'Play preview'
                          }
                          aria-label={
                            isPlayingCard ? 'Pause preview' : 'Play preview'
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            setPlayingVideoId((prev) =>
                              prev === vid.id ? null : vid.id,
                            );
                          }}
                        >
                          {isPlayingCard ? '❚❚' : '▶'}
                        </StyledMiniPlayButton>
                      </StyledVideoOverlayTop>

                      <StyledVideoBottomOverlay>
                        <StyledUsagePill
                          data-used={totalUses > 0}
                          title={usageTooltip}
                        >
                          {usageLabel}
                        </StyledUsagePill>
                        {vid.mediaMeta?.durationSec && (
                          <StyledDurationPill>
                            {Math.round(vid.mediaMeta.durationSec)}s
                          </StyledDurationPill>
                        )}
                      </StyledVideoBottomOverlay>
                    </StyledVideoBox>
                    <StyledCardMeta>
                      {isEditingMeta ? (
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                          }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="text"
                            value={videoTitleDraft}
                            onChange={(e) => setVideoTitleDraft(e.target.value)}
                            placeholder="Video title"
                            style={{
                              background: themeCssVariables.background.primary,
                              border: `1px solid ${themeCssVariables.border.color.medium}`,
                              borderRadius: 6,
                              color: themeCssVariables.font.color.primary,
                              fontSize: 12,
                              padding: '4px 6px',
                            }}
                          />
                          <input
                            type="text"
                            value={videoNotesDraft}
                            onChange={(e) => setVideoNotesDraft(e.target.value)}
                            placeholder="Motion / pacing notes"
                            style={{
                              background: themeCssVariables.background.primary,
                              border: `1px solid ${themeCssVariables.border.color.medium}`,
                              borderRadius: 6,
                              color: themeCssVariables.font.color.primary,
                              fontSize: 11,
                              padding: '4px 6px',
                            }}
                          />
                          <StyledCardActionsRow>
                            <StyledCardActionBtn
                              type="button"
                              disabled={savingVideoMeta}
                              onClick={() =>
                                void handleSaveReferenceVideoMeta(vid.id)
                              }
                            >
                              {savingVideoMeta ? 'Saving…' : 'Save'}
                            </StyledCardActionBtn>
                            <StyledCardActionBtn
                              type="button"
                              disabled={savingVideoMeta}
                              onClick={() => setEditingMetaVideoId(null)}
                            >
                              Cancel
                            </StyledCardActionBtn>
                          </StyledCardActionsRow>
                        </div>
                      ) : (
                        <>
                          <strong>{vid.title}</strong>
                          <span>{vid.notes || vid.originalFileName}</span>
                          <StyledScopeTag>
                            {vid.companyId ? 'Client' : 'Shared agency'}
                          </StyledScopeTag>
                          <StyledCardActionsRow
                            onClick={(e) => e.stopPropagation()}
                          >
                            {confirmDeleteVideoId === vid.id ? (
                              <>
                                <StyledCardActionBtn
                                  type="button"
                                  data-danger="true"
                                  disabled={deletingVideoId === vid.id}
                                  onClick={() =>
                                    void handleDeleteReferenceVideo(vid.id)
                                  }
                                >
                                  {deletingVideoId === vid.id
                                    ? 'Deleting…'
                                    : 'Confirm'}
                                </StyledCardActionBtn>
                                <StyledCardActionBtn
                                  type="button"
                                  disabled={deletingVideoId === vid.id}
                                  onClick={() => setConfirmDeleteVideoId(null)}
                                >
                                  Cancel
                                </StyledCardActionBtn>
                              </>
                            ) : (
                              <>
                                <StyledCardActionBtn
                                  type="button"
                                  title="Rename or edit notes"
                                  onClick={() => {
                                    setError(null);
                                    setEditingMetaVideoId(vid.id);
                                    setVideoTitleDraft(vid.title);
                                    setVideoNotesDraft(vid.notes || '');
                                  }}
                                >
                                  Edit
                                </StyledCardActionBtn>
                                <StyledCardActionBtn
                                  type="button"
                                  title="Trim this uploaded reference video"
                                  onClick={() => {
                                    setError(null);
                                    setPlayingVideoId(null);
                                    setEditingRefVideo(vid);
                                  }}
                                >
                                  ✂ Trim
                                </StyledCardActionBtn>
                                <StyledCardActionBtn
                                  type="button"
                                  data-danger="true"
                                  title="Delete this reference video from library"
                                  onClick={() => setConfirmDeleteVideoId(vid.id)}
                                >
                                  Delete
                                </StyledCardActionBtn>
                              </>
                            )}
                          </StyledCardActionsRow>
                        </>
                      )}
                    </StyledCardMeta>
                  </StyledCard>
                );
              })}
            </StyledGrid>
          )}
        </StyledBody>
      </StyledModal>
    </StyledBackdrop>

      {pendingTrimFile && (
        <DeliveryStudioVideoTrimmerModal
          file={pendingTrimFile}
          companyId={companyId}
          projectId={projectId}
          onSaved={async (uploaded) => {
            await onCreated();
            if (uploaded?.id) {
              onSelectReferenceVideo(uploaded);
            }
            setPendingTrimFile(null);
            onClose();
          }}
          onCancel={() => setPendingTrimFile(null)}
        />
      )}

      {editingRefVideo && (
        <DeliveryStudioVideoTrimmerModal
          existingVideo={editingRefVideo}
          companyId={companyId}
          projectId={projectId}
          onSaved={async (updated) => {
            await onCreated();
            if (updated?.id && (editingRefVideo.id === selectedId || updated.id !== editingRefVideo.id)) {
              onSelectReferenceVideo(updated);
            }
            setEditingRefVideo(null);
          }}
          onCancel={() => setEditingRefVideo(null)}
        />
      )}

      {previewPreset && (
        <StyledPreviewBackdrop onClick={() => setPreviewPresetId(null)}>
          <StyledPreviewDialog
            role="dialog"
            aria-modal="true"
            aria-label={previewPreset.name}
            onClick={(event) => event.stopPropagation()}
          >
            <StyledPreviewMedia>
              {previewPreset.thumbnailPath ? (
                <img
                  src={studioMediaUrl(previewPreset.thumbnailPath)}
                  alt={previewPreset.name}
                />
              ) : (
                <StyledPreviewGlyph>
                  {previewPreset.name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((word) => word[0]?.toUpperCase() ?? '')
                    .join('')}
                </StyledPreviewGlyph>
              )}
              {filteredPresets.length > 1 && (
                <>
                  <StyledPreviewNavButton
                    type="button"
                    data-side="left"
                    aria-label={`Previous ${presetNoun}`}
                    disabled={previewIndex <= 0}
                    onClick={() => showAdjacentPreview(-1)}
                  >
                    ‹
                  </StyledPreviewNavButton>
                  <StyledPreviewNavButton
                    type="button"
                    data-side="right"
                    aria-label={`Next ${presetNoun}`}
                    disabled={previewIndex >= filteredPresets.length - 1}
                    onClick={() => showAdjacentPreview(1)}
                  >
                    ›
                  </StyledPreviewNavButton>
                </>
              )}
            </StyledPreviewMedia>
            <StyledPreviewInfo>
              <h4>{previewPreset.name}</h4>
              <StyledScopeTag>
                {previewPreset.companyId ? 'Client' : 'Shared agency'}
              </StyledScopeTag>
              {!previewPreset.thumbnailPath && (
                <StyledPreviewSection>
                  <p>
                    No reference photo yet. Add one from the card so this{' '}
                    {presetNoun} can be used in videos.
                  </p>
                </StyledPreviewSection>
              )}
              {previewPreset.description && (
                <StyledPreviewSection>
                  <span>Description</span>
                  <p>{previewPreset.description}</p>
                </StyledPreviewSection>
              )}
              {previewPreset.masterPrompt && (
                <StyledPreviewSection>
                  <span>Prompt</span>
                  <p>{previewPreset.masterPrompt}</p>
                </StyledPreviewSection>
              )}
              <StyledPreviewActions>
                <StyledPreviewPrimaryButton
                  type="button"
                  onClick={() => {
                    onSelectPreset(previewPreset);
                    setPreviewPresetId(null);
                    onClose();
                  }}
                >
                  {previewPreset.id === selectedId
                    ? `Keep this ${presetNoun}`
                    : `Use this ${presetNoun}`}
                </StyledPreviewPrimaryButton>
                <StyledCardActionBtn
                  type="button"
                  onClick={() => {
                    setPreviewPresetId(null);
                    openEditPreset(previewPreset);
                  }}
                >
                  Edit
                </StyledCardActionBtn>
                <StyledCardActionBtn
                  type="button"
                  onClick={() => setPreviewPresetId(null)}
                >
                  Close
                </StyledCardActionBtn>
              </StyledPreviewActions>
            </StyledPreviewInfo>
          </StyledPreviewDialog>
        </StyledPreviewBackdrop>
      )}
    </>
  );
};

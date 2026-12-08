import { type DocumentNode } from 'graphql';
import { createStore, Provider } from 'jotai';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { DeliveryStudioHooksStage } from '@/delivery/studio/DeliveryStudioHooksStage';
import {
  type StudioAssetDTO,
  type StudioDriveFoldersResponseDTO,
  type StudioHookProjectDTO,
} from '@/delivery/studio/delivery-studio.types';

const mockLinkDriveFolder = jest.fn();
const mockRemoveDriveFolder = jest.fn();
const mockRenderHooks = jest.fn();
const mockSyncDeliverableToDrive = jest.fn();
const mockSuggestHooks = jest.fn();
const mockSaveVideoToDrive = jest.fn();
const mockSaveHookDefault = jest.fn();
const mockUpsertPreset = jest.fn();
const mockArchiveAsset = jest.fn();
const mockDriveRefetch = jest.fn(async () => ({}));
const mockHookProjectRefetch = jest.fn(async () => ({}));

let mockDriveInfo: StudioDriveFoldersResponseDTO;
let mockHookProject: StudioHookProjectDTO | null;

const getOperationName = (document: DocumentNode): string | undefined =>
  document.definitions.find(
    (definition) => definition.kind === 'OperationDefinition',
  )?.name?.value;

jest.mock('@apollo/client/react', () => ({
  useQuery: (document: DocumentNode) => {
    const op = getOperationName(document);
    if (op === 'DeliveryStudioClientDriveFolders') {
      return {
        data: { deliveryStudioClientDriveFolders: mockDriveInfo },
        loading: false,
        refetch: mockDriveRefetch,
      };
    }
    if (op === 'DeliveryStudioHookProject') {
      return {
        data: { deliveryStudioHookProject: mockHookProject },
        loading: false,
        refetch: mockHookProjectRefetch,
      };
    }
    return { data: undefined, loading: false, refetch: jest.fn() };
  },
  useMutation: (document: DocumentNode) => {
    const op = getOperationName(document);
    switch (op) {
      case 'LinkDeliveryStudioClientDriveFolder':
        return [mockLinkDriveFolder];
      case 'RemoveDeliveryStudioClientDriveFolder':
        return [mockRemoveDriveFolder];
      case 'RenderDeliveryStudioVideoHooks':
        return [mockRenderHooks];
      case 'SyncDeliveryDeliverableToDrive':
        return [mockSyncDeliverableToDrive];
      case 'SuggestDeliveryStudioVideoHooks':
        return [mockSuggestHooks];
      case 'SaveDeliveryStudioVideoToDrive':
        return [mockSaveVideoToDrive];
      case 'SaveDeliveryStudioHookDefault':
        return [mockSaveHookDefault];
      case 'UpsertDeliveryStudioPreset':
        return [mockUpsertPreset];
      case 'ArchiveDeliveryStudioAsset':
        return [mockArchiveAsset];
      default:
        return [jest.fn()];
    }
  },
}));

jest.mock('@/delivery/studio/DeliveryStudioFontPicker', () => ({
  DeliveryStudioFontPicker: () => <div>Font Picker</div>,
}));

jest.mock('@/delivery/studio/DeliveryStudioVideoEditorModal', () => ({
  DeliveryStudioVideoEditorModal: () => null,
}));

jest.mock('@/delivery/deliverables/renderHookOverlayCanvas', () => ({
  renderHookOverlayToPngBlob: jest.fn(async () => new Blob(['png'])),
}));

const COMPANY_ID = '44444444-4444-4444-8444-444444444444';
const PROJECT_ID = '55555555-5555-4555-8555-555555555555';

const sampleVideo: StudioAssetDTO = {
  id: 'video-asset-1',
  companyId: COMPANY_ID,
  projectId: PROJECT_ID,
  kind: 'GENERATED_VIDEO',
  productKitId: null,
  referenceVideoId: null,
  characterAssetId: null,
  presetId: null,
  jobId: null,
  title: 'Summer Launch Video',
  promptUsed: '',
  modelKey: 'seedance-2.5',
  providerUsed: 'upload',
  mimeType: 'video/mp4',
  sizeBytes: 1_200_000,
  mediaMeta: { durationSec: 12, width: 1080, height: 1920 },
  approved: true,
  deliverableId: 'deliv-1',
  hookProjectId: 'hp-1',
  tags: [],
  metadata: {},
  mediaPath: '/media/summer.mp4',
  thumbnailPath: null,
  createdAt: '2026-12-06T00:00:00Z',
  updatedAt: '2026-12-06T00:00:00Z',
};

const renderStage = () => {
  const store = createStore();
  return render(
    <Provider store={store}>
      <MemoryRouter
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <DeliveryStudioHooksStage
          companyId={COMPANY_ID}
          clientName="Acme"
          projectId={PROJECT_ID}
          selectedVideo={sampleVideo}
          videos={[sampleVideo]}
          hookPresets={[]}
          hookDefault={null}
          hasClientHookDefault={false}
          onRefreshWorkspace={jest.fn()}
        />
      </MemoryRouter>
    </Provider>,
  );
};

describe('DeliveryStudioHooksStage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDriveInfo = {
      connected: true,
      clientMapped: true,
      rootFolderId: 'root-videos',
      rootFolderName: 'Client Videos',
      rootFolderWebUrl: 'https://drive.google.com/drive/folders/root-videos',
      selectedRootFolderId: 'root-videos',
      rootFolders: [
        {
          id: 'root-videos',
          name: 'Client Videos',
          webViewLink: 'https://drive.google.com/drive/folders/root-videos',
          projectId: PROJECT_ID,
          isDefault: true,
        },
      ],
      monthStartDay: 1,
      activeCycleLabel: 'Dec 1 – Dec 31, 2026',
      expectedMonthFolderName: 'December 2026',
      matchedMonthFolder: null,
      selectedFolder: {
        id: 'root-videos',
        name: 'Client Videos',
        webViewLink: 'https://drive.google.com/drive/folders/root-videos',
      },
      isDirectRootContainer: true,
      monthItems: [
        {
          id: 'f-35',
          name: 'video35',
          kind: 'folder',
          mimeType: 'application/vnd.google-apps.folder',
          webViewLink: 'https://drive.google.com/drive/folders/f-35',
          sequenceNumber: 35,
        },
      ],
      nextSequenceNumber: 36,
      detectedFolderPrefix: 'video',
      suggestedFolderName: 'video 36',
      monthFolderCount: 35,
      monthVideoCount: 0,
      subfolders: [
        {
          id: 'f-35',
          name: 'video35',
          webViewLink: 'https://drive.google.com/drive/folders/f-35',
        },
      ],
    };
    mockHookProject = null;
  });

  it('auto-opens inline Google Drive link form when client is unmapped and submits pasted folder URL with projectId', async () => {
    const user = userEvent.setup();
    mockDriveInfo = {
      ...mockDriveInfo,
      clientMapped: false,
      rootFolderId: null,
      rootFolderName: null,
      rootFolders: [],
      selectedRootFolderId: null,
      isDirectRootContainer: false,
      selectedFolder: null,
      monthItems: [],
      subfolders: [],
    };
    mockLinkDriveFolder.mockResolvedValue({
      data: {
        linkDeliveryStudioClientDriveFolder: {
          linkedFolder: {
            id: '1NewDriveFolderId123',
            name: 'New Client Folder',
            webViewLink:
              'https://drive.google.com/drive/folders/1NewDriveFolderId123',
            projectId: PROJECT_ID,
            isDefault: true,
          },
        },
      },
    });

    renderStage();

    const urlInput = screen.getByLabelText(/Google Drive folder URL or ID/i);
    await user.type(
      urlInput,
      'https://drive.google.com/drive/folders/1NewDriveFolderId123',
    );
    await user.click(
      screen.getByRole('button', { name: /Link Drive Folder/i }),
    );

    await waitFor(() => {
      expect(mockLinkDriveFolder).toHaveBeenCalledWith({
        variables: {
          input: {
            companyId: COMPANY_ID,
            projectId: PROJECT_ID,
            folderUrlOrId:
              'https://drive.google.com/drive/folders/1NewDriveFolderId123',
            label: undefined,
            setAsDefault: true,
          },
        },
      });
    });
    expect(mockDriveRefetch).toHaveBeenCalled();
  });

  it('updates live hook preview box width and Fixed vs Fit text sizing immediately', async () => {
    const user = userEvent.setup();
    renderStage();

    const customInput = screen.getByPlaceholderText(
      /Write a custom text hook/i,
    );
    await user.type(customInput, 'Short hook{enter}');

    const anchor = screen.getByTestId('hook-overlay-anchor');
    const box = screen.getByTestId('hook-overlay-box');
    expect(anchor).toHaveStyle({ width: '78%' });
    expect(box).toHaveStyle({ width: '100%' });

    const widthSlider = screen.getByLabelText('Box width');
    fireEvent.change(widthSlider, { target: { value: '92' } });
    expect(anchor).toHaveStyle({ width: '92%' });

    await user.click(screen.getByRole('button', { name: 'Fit text' }));
    expect(box).toHaveStyle({ width: 'auto' });
  });

  it('prefills video 36, defaults original.mp4 ON, shows 1.mp4..2.mp4 + original.mp4, and supports READY download & Retry Drive Upload', async () => {
    const user = userEvent.setup();
    mockHookProject = {
      id: 'hp-1',
      deliverableId: 'deliv-1',
      deliverable: {
        id: 'deliv-1',
        driveWebUrl: null,
        driveSyncStatus: 'FAILED',
        driveSyncError: 'Google Drive rate limit exceeded',
      },
      status: 'READY',
      websiteUrl: null,
      videoAnalysis: null,
      aiSuggestions: [],
      variations: [
        {
          id: 'var-1',
          variationNumber: 1,
          label: 'Variation 1',
          hookText: 'Stop scrolling right now',
          angleTag: 'Custom',
          rationale: '',
          renderStatus: 'READY',
          renderProgress: 100,
          renderError: null,
          hasOutput: true,
          streamPath: '/media/var-1.mp4',
          driveSyncStatus: 'FAILED',
          // Even if an older driveWebUrl exists, FAILED status must show "Drive Failed" instead of stale "Synced ↗"
          driveWebUrl: 'https://drive.google.com/file/d/stale-file/view',
          driveSyncError: 'Upload interrupted',
        },
      ],
    };
    mockSyncDeliverableToDrive.mockResolvedValue({
      data: {
        syncDeliveryDeliverableToDrive: { queued: true, message: 'Queued' },
      },
    });

    renderStage();

    // Add 2 selected hooks so variation folder path & checkbox render
    const customInput = screen.getByPlaceholderText(
      /Write a custom text hook/i,
    );
    await user.type(customInput, 'First winning hook{enter}');
    await user.type(customInput, 'Second winning hook{enter}');

    const folderInput = screen.getByLabelText(/Folder name/i);
    expect(folderInput).toHaveValue('video 36');
    expect(
      screen.getByText(
        /Client Videos \/ video 36 \/ 1\.mp4…2\.mp4 \+ original\.mp4/,
      ),
    ).toBeInTheDocument();

    // READY variation shows Download link for 1.mp4
    const downloadLink = screen.getByRole('link', { name: 'Download' });
    expect(downloadLink).toHaveAttribute('download', '1.mp4');

    // Surfaces Drive error, shows Drive Failed (not stale Synced ↗), and triggers retry mutation
    expect(
      screen.getByText('Google Drive rate limit exceeded'),
    ).toBeInTheDocument();
    expect(screen.getByText('Drive Failed')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Synced/i })).toBeNull();
    await user.click(
      screen.getByRole('button', { name: /Retry Drive Upload/i }),
    );
    expect(mockSyncDeliverableToDrive).toHaveBeenCalledWith({
      variables: { deliverableId: 'deliv-1' },
    });
  });
});

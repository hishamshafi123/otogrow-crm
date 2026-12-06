import { Readable } from 'node:stream';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { google } from 'googleapis';
import { type DataSource } from 'typeorm';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { type FileStorageDriverFactory } from 'src/engine/core-modules/file-storage/file-storage-driver.factory';
import { type MessageQueueService } from 'src/engine/core-modules/message-queue/services/message-queue.service';
import { type SecretEncryptionService } from 'src/engine/core-modules/secret-encryption/secret-encryption.service';
import { type TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { type GlobalWorkspaceOrmManager } from 'src/engine/twenty-orm/global-workspace-datasource/global-workspace-orm.manager';
import { DeliveryService } from 'src/modules/delivery/delivery.service';
import { DeliveryClientDriveMappingEntity } from 'src/modules/delivery/deliverables/entities/delivery-client-drive-mapping.entity';
import { DeliveryDeliverableEntity } from 'src/modules/delivery/deliverables/entities/delivery-deliverable.entity';
import { DeliveryDriveConnectionEntity } from 'src/modules/delivery/deliverables/entities/delivery-drive-connection.entity';
import { DeliveryVideoHookVariationEntity } from 'src/modules/delivery/deliverables/entities/delivery-video-hook-variation.entity';
import { DeliveryDriveService } from 'src/modules/delivery/deliverables/delivery-drive.service';
import { DeliveryProjectEntity } from 'src/modules/delivery/entities/delivery-project.entity';
import { DeliveryFinanceV2InvoiceScheduleEntity } from 'src/modules/delivery/finance-v2/entities/delivery-finance-v2-invoice-schedule.entity';

const WORKSPACE_ID = '11111111-1111-4111-8111-111111111111';
const MEMBER_ID = '22222222-2222-4222-8222-222222222222';
const USER_WS_ID = '33333333-3333-4333-8333-333333333333';
const COMPANY_ID = '44444444-4444-4444-8444-444444444444';
const PROJECT_ID = '55555555-5555-4555-8555-555555555555';
const DELIVERABLE_ID = '66666666-6666-4666-8666-666666666666';

const makeAuth = (): WorkspaceAuthContext =>
  ({
    type: 'user',
    workspace: { id: WORKSPACE_ID },
    workspaceMemberId: MEMBER_ID,
    userWorkspaceId: USER_WS_ID,
  }) as unknown as WorkspaceAuthContext;

type InMemoryRepo = {
  store: Record<string, unknown>[];
  findOne: jest.Mock;
  findOneBy: jest.Mock;
  findOneByOrFail: jest.Mock;
  find: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  createQueryBuilder: jest.Mock;
};

const matchesWhere = (
  row: Record<string, unknown>,
  where?: Record<string, unknown>,
): boolean => {
  if (!where) return true;
  return Object.entries(where).every(([key, expected]) => {
    if (expected === undefined) return true;
    if (
      typeof expected === 'object' &&
      expected !== null &&
      '_type' in expected &&
      (expected as { _type?: string })._type === 'isNull'
    ) {
      return row[key] === null || row[key] === undefined;
    }
    return row[key] === expected;
  });
};

const createInMemoryRepo = (
  initial: Record<string, unknown>[] = [],
): InMemoryRepo => {
  const store = initial.map((row) => ({ ...row }));
  const findOne = jest.fn(
    async (opts?: { where?: Record<string, unknown> }) => {
      return store.find((row) => matchesWhere(row, opts?.where)) ?? null;
    },
  );
  const findOneBy = jest.fn(async (where?: Record<string, unknown>) => {
    return store.find((row) => matchesWhere(row, where)) ?? null;
  });
  const findOneByOrFail = jest.fn(async (where?: Record<string, unknown>) => {
    const found = store.find((row) => matchesWhere(row, where));
    if (!found) throw new Error('Entity not found');
    return found;
  });
  const find = jest.fn(async (opts?: { where?: Record<string, unknown> }) => {
    return store.filter((row) => matchesWhere(row, opts?.where));
  });
  const create = jest.fn((data: Record<string, unknown>) => ({ ...data }));
  const save = jest.fn(async (entity: Record<string, unknown>) => {
    const idx = entity.id ? store.findIndex((r) => r.id === entity.id) : -1;
    if (idx >= 0) {
      store[idx] = { ...store[idx], ...entity };
      return store[idx];
    }
    const next = { id: entity.id ?? `gen-${store.length + 1}`, ...entity };
    store.push(next);
    return next;
  });
  const update = jest.fn(
    async (where: Record<string, unknown>, patch: Record<string, unknown>) => {
      for (let i = 0; i < store.length; i += 1) {
        if (matchesWhere(store[i], where)) {
          store[i] = { ...store[i], ...patch };
        }
      }
      return { affected: 1 };
    },
  );
  const createQueryBuilder = jest.fn(() => {
    type MockQueryBuilder = {
      addSelect: jest.Mock;
      where: jest.Mock;
      andWhere: jest.Mock;
      getOne: jest.Mock;
    };
    const builder: MockQueryBuilder = {
      addSelect: jest.fn(() => builder),
      where: jest.fn(() => builder),
      andWhere: jest.fn(() => builder),
      getOne: jest.fn(async () => store.find((row) => !row.revokedAt) ?? null),
    };
    return builder;
  });

  return {
    store,
    findOne,
    findOneBy,
    findOneByOrFail,
    find,
    create,
    save,
    update,
    createQueryBuilder,
  };
};

const buildHarness = (options?: {
  isManager?: boolean;
  projectMembers?: string[];
  mappings?: Record<string, unknown>[];
  deliverables?: Record<string, unknown>[];
  variations?: Record<string, unknown>[];
  connected?: boolean;
}) => {
  const repos = new Map<unknown, InMemoryRepo>();
  repos.set(WorkspaceEntity, createInMemoryRepo([{ id: WORKSPACE_ID }]));
  repos.set(
    DeliveryDriveConnectionEntity,
    createInMemoryRepo(
      options?.connected === false
        ? []
        : [
            {
              id: 'conn-1',
              workspaceId: WORKSPACE_ID,
              googleEmail: 'ops@otogrow.com',
              encryptedAccessToken: 'enc-access',
              encryptedRefreshToken: 'enc-refresh',
              tokenExpiresAt: new Date(Date.now() + 3_600_000),
              rootFolderId: 'ws-root',
              rootFolderName: 'Clients',
              monthFolderPattern: '{Month} {YYYY}',
              folderMode: 'FLAT',
              includeOriginalInVariationFolder: true,
              revokedAt: null,
            },
          ],
    ),
  );
  repos.set(
    DeliveryClientDriveMappingEntity,
    createInMemoryRepo(options?.mappings ?? []),
  );
  repos.set(
    DeliveryProjectEntity,
    createInMemoryRepo([
      {
        id: PROJECT_ID,
        workspaceId: WORKSPACE_ID,
        companyId: COMPANY_ID,
        name: 'Client Ads',
        memberIds: options?.projectMembers ?? [MEMBER_ID],
      },
    ]),
  );
  repos.set(DeliveryFinanceV2InvoiceScheduleEntity, createInMemoryRepo([]));
  repos.set(
    DeliveryDeliverableEntity,
    createInMemoryRepo(options?.deliverables ?? []),
  );
  repos.set(
    DeliveryVideoHookVariationEntity,
    createInMemoryRepo(options?.variations ?? []),
  );

  const getRepository = jest.fn((entity: unknown) => {
    const existing = repos.get(entity);
    if (existing) return existing;
    const created = createInMemoryRepo([]);
    repos.set(entity, created);
    return created;
  });

  const manager = {
    getRepository,
    query: jest.fn(async () => []),
  };

  const dataSource = {
    getRepository,
    transaction: jest.fn(async (cb: (em: typeof manager) => unknown) =>
      cb(manager),
    ),
  } as unknown as DataSource;

  const delivery = {
    actor: jest.fn(async () => ({
      isManager: options?.isManager ?? true,
      memberId: MEMBER_ID,
    })),
  } as unknown as DeliveryService;

  const secretEncryption = {
    decryptVersionedOrThrow: jest.fn(() => 'decrypted-token'),
    encryptVersioned: jest.fn(() => 'encrypted-token'),
  } as unknown as SecretEncryptionService;

  const twentyConfigService = {
    get: jest.fn((key: string) => {
      if (key === 'AUTH_GOOGLE_CLIENT_ID') return 'google-client-id';
      if (key === 'AUTH_GOOGLE_CLIENT_SECRET') return 'google-client-secret';
      if (key === 'SERVER_URL') return 'https://crm.otogrow.com';
      return '';
    }),
  } as unknown as TwentyConfigService;

  const storageDriver = {
    readFile: jest.fn(async ({ filePath }: { filePath: string }) =>
      Readable.from([Buffer.from(`video-bytes:${filePath}`)]),
    ),
  };
  const storage = {
    getCurrentDriver: jest.fn(() => storageDriver),
  } as unknown as FileStorageDriverFactory;

  const orm = {
    getGlobalDatasourceForWorkspace: jest.fn(),
  } as unknown as GlobalWorkspaceOrmManager;

  const driveSyncQueue = {
    add: jest.fn(async () => undefined),
  } as unknown as MessageQueueService;

  const driveFiles = {
    get: jest.fn(),
    list: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  };

  jest.spyOn(google, 'drive').mockReturnValue({
    files: driveFiles,
  } as unknown as ReturnType<typeof google.drive>);

  const service = new DeliveryDriveService(
    dataSource,
    delivery,
    secretEncryption,
    twentyConfigService,
    storage,
    orm,
    driveSyncQueue,
  );

  return { service, repos, driveFiles, storageDriver, driveSyncQueue };
};

describe('DeliveryDriveService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('linkClientFolderByUrl & access control', () => {
    it('allows assigned project staff to link a Google Drive folder URL and saves projectId', async () => {
      const { service, repos, driveFiles } = buildHarness({
        isManager: false,
        projectMembers: [MEMBER_ID],
      });

      driveFiles.get.mockResolvedValue({
        data: {
          id: '1AbC_DefGhIjKlMnOpQr',
          name: 'Client Video Library',
          mimeType: 'application/vnd.google-apps.folder',
          trashed: false,
          webViewLink:
            'https://drive.google.com/drive/folders/1AbC_DefGhIjKlMnOpQr',
        },
      });

      const result = await service.linkClientFolderByUrl(makeAuth(), {
        companyId: COMPANY_ID,
        projectId: PROJECT_ID,
        folderUrlOrId:
          'https://drive.google.com/drive/folders/1AbC_DefGhIjKlMnOpQr?usp=sharing',
        label: 'Reels',
        setAsDefault: true,
      });

      expect(result.linkedFolder).toEqual(
        expect.objectContaining({
          id: '1AbC_DefGhIjKlMnOpQr',
          name: 'Client Video Library',
          label: 'Reels',
          projectId: PROJECT_ID,
          isDefault: true,
        }),
      );
      const savedMapping = repos.get(DeliveryClientDriveMappingEntity)!
        .store[0];
      expect(savedMapping.rootFolderId).toBe('1AbC_DefGhIjKlMnOpQr');
    });

    it('rejects unassigned non-manager staff when linking a Drive folder', async () => {
      const { service } = buildHarness({
        isManager: false,
        projectMembers: ['99999999-9999-4999-8999-999999999999'],
      });

      await expect(
        service.linkClientFolderByUrl(makeAuth(), {
          companyId: COMPANY_ID,
          folderUrlOrId:
            'https://drive.google.com/drive/folders/1AbC_DefGhIjKlMnOpQr',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects Google Drive single-file URLs instead of folder links', async () => {
      const { service } = buildHarness({ isManager: true });

      await expect(
        service.linkClientFolderByUrl(makeAuth(), {
          companyId: COMPANY_ID,
          folderUrlOrId:
            'https://drive.google.com/file/d/1AbC_DefGhIjKlMnOpQr/view',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects linking a projectId that does not belong to the client or linking the shared workspace root', async () => {
      const { service } = buildHarness({ isManager: true });

      await expect(
        service.linkClientFolderByUrl(makeAuth(), {
          companyId: COMPANY_ID,
          projectId: '99999999-9999-4999-8999-999999999999',
          folderUrlOrId:
            'https://drive.google.com/drive/folders/1AbC_DefGhIjKlMnOpQr',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.linkClientFolderByUrl(makeAuth(), {
          companyId: COMPANY_ID,
          folderUrlOrId: 'ws-root',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('listClientSubfolders (flat numbered Drive folders & project auto-selection)', () => {
    it('auto-selects project-linked root folder and suggests video 36 when video1..video35 exist directly in root', async () => {
      const { service, driveFiles } = buildHarness({
        mappings: [
          {
            id: 'map-1',
            workspaceId: WORKSPACE_ID,
            companyId: COMPANY_ID,
            companyName: 'Acme',
            rootFolderId: 'root-general',
            rootFolderName: 'General',
            rootFolderWebUrl:
              'https://drive.google.com/drive/folders/root-general',
            monthStartDay: 1,
            monthFolderPatternOverride: null,
            monthFolderCache: {
              __meta__: {
                extraRootFolders: [
                  {
                    id: 'root-project',
                    name: 'Client Videos',
                    webViewLink:
                      'https://drive.google.com/drive/folders/root-project',
                    projectId: PROJECT_ID,
                  },
                ],
              },
            },
          },
        ],
      });

      const flatVideoFolders = [
        {
          id: 'vid-1',
          name: 'video1',
          mimeType: 'application/vnd.google-apps.folder',
          webViewLink: 'https://drive.google.com/drive/folders/vid-1',
        },
        {
          id: 'vid-35',
          name: 'video35',
          mimeType: 'application/vnd.google-apps.folder',
          webViewLink: 'https://drive.google.com/drive/folders/vid-35',
        },
      ];

      driveFiles.list.mockResolvedValue({
        data: { files: flatVideoFolders },
      });

      const res = await service.listClientSubfolders(
        makeAuth(),
        COMPANY_ID,
        null,
        null,
        null,
        PROJECT_ID,
      );

      expect(res.selectedRootFolderId).toBe('root-project');
      expect(res.rootFolderName).toBe('Client Videos');
      expect(res.isDirectRootContainer).toBe(true);
      expect(res.nextSequenceNumber).toBe(36);
      expect(res.detectedFolderPrefix).toBe('video');
      expect(res.suggestedFolderName).toBe('video 36');
      expect(res.monthItems.map((i) => i.name)).toEqual(['video1', 'video35']);
    });

    it('blocks arbitrary requestedFolderId outside the client linked Drive root', async () => {
      const { service, driveFiles } = buildHarness({
        mappings: [
          {
            id: 'map-1',
            workspaceId: WORKSPACE_ID,
            companyId: COMPANY_ID,
            companyName: 'Acme',
            rootFolderId: 'root-client',
            rootFolderName: 'Acme Drive',
            rootFolderWebUrl:
              'https://drive.google.com/drive/folders/root-client',
            monthStartDay: 1,
            monthFolderPatternOverride: null,
            monthFolderCache: {},
          },
        ],
      });

      driveFiles.list.mockResolvedValue({ data: { files: [] } });
      driveFiles.get.mockResolvedValue({
        data: {
          id: 'other-agency-folder',
          name: 'Finance Secrets',
          mimeType: 'application/vnd.google-apps.folder',
          parents: ['unrelated-root'],
          trashed: false,
        },
      });

      await expect(
        service.listClientSubfolders(
          makeAuth(),
          COMPANY_ID,
          null,
          null,
          'other-agency-folder',
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('syncDeliverableToDrive (batch variations + original.mp4)', () => {
    it('does not upload a standalone original while variations are still QUEUED or RENDERING', async () => {
      const { service, repos, driveFiles } = buildHarness({
        deliverables: [
          {
            id: DELIVERABLE_ID,
            workspaceId: WORKSPACE_ID,
            companyId: COMPANY_ID,
            projectId: PROJECT_ID,
            assetKind: 'VIDEO',
            serviceKey: 'AI Video',
            monthKey: '2026-12',
            sequenceNumber: 36,
            mimeType: 'video/mp4',
            storageKey: 'deliverables/original.mp4',
            storageState: 'LOCAL',
            hasVariations: true,
            mediaMeta: {
              driveTargetFolderId: 'root-flat',
              driveItemFolderName: 'video 36',
              includeOriginalInVariationFolder: true,
            },
            driveSyncStatus: 'NOT_SYNCED',
          },
        ],
        variations: [
          {
            id: 'var-1',
            workspaceId: WORKSPACE_ID,
            deliverableId: DELIVERABLE_ID,
            variationNumber: 1,
            renderStatus: 'READY',
            outputStorageKey: 'hooks/1.mp4',
          },
          {
            id: 'var-2',
            workspaceId: WORKSPACE_ID,
            deliverableId: DELIVERABLE_ID,
            variationNumber: 2,
            renderStatus: 'RENDERING',
            outputStorageKey: null,
          },
        ],
      });

      await service.syncDeliverableToDrive(WORKSPACE_ID, DELIVERABLE_ID);

      expect(driveFiles.create).not.toHaveBeenCalled();
      expect(driveFiles.update).not.toHaveBeenCalled();
      const deliv = repos.get(DeliveryDeliverableEntity)!.store[0];
      expect(deliv.driveSyncStatus).toBe('QUEUED');
    });

    it('creates sibling folder video 36 without renaming older video 35 and uploads 1.mp4, 2.mp4, and original.mp4', async () => {
      const { service, repos, driveFiles } = buildHarness({
        mappings: [
          {
            id: 'map-1',
            workspaceId: WORKSPACE_ID,
            companyId: COMPANY_ID,
            companyName: 'Acme',
            rootFolderId: 'root-flat',
            rootFolderName: 'Client Videos',
            rootFolderWebUrl:
              'https://drive.google.com/drive/folders/root-flat',
            monthStartDay: 1,
            monthFolderPatternOverride: null,
            monthFolderCache: {},
          },
        ],
        deliverables: [
          {
            id: DELIVERABLE_ID,
            workspaceId: WORKSPACE_ID,
            companyId: COMPANY_ID,
            projectId: PROJECT_ID,
            assetKind: 'VIDEO',
            serviceKey: 'AI Video',
            monthKey: '2026-12',
            sequenceNumber: 36,
            mimeType: 'video/mp4',
            storageKey: 'deliverables/original.mp4',
            storageState: 'LOCAL',
            hasVariations: true,
            // Previously synced folder video 35 must NOT be renamed when video 36 is requested
            driveFolderId: 'folder-video-35',
            driveFileId: 'old-original-file-35',
            mediaMeta: {
              driveTargetFolderId: 'root-flat',
              driveItemFolderName: 'video 36',
              includeOriginalInVariationFolder: true,
            },
            driveSyncStatus: 'QUEUED',
          },
        ],
        variations: [
          {
            id: 'var-1',
            workspaceId: WORKSPACE_ID,
            deliverableId: DELIVERABLE_ID,
            variationNumber: 1,
            renderStatus: 'READY',
            outputStorageKey: 'hooks/v1.mp4',
            storageState: 'LOCAL',
            driveFileId: null,
          },
          {
            id: 'var-2',
            workspaceId: WORKSPACE_ID,
            deliverableId: DELIVERABLE_ID,
            variationNumber: 2,
            renderStatus: 'READY',
            outputStorageKey: 'hooks/v2.mp4',
            storageState: 'LOCAL',
            driveFileId: null,
          },
        ],
      });

      driveFiles.get.mockImplementation(
        async ({ fileId }: { fileId: string }) => {
          if (fileId === 'root-flat') {
            return {
              data: {
                id: 'root-flat',
                name: 'Client Videos',
                mimeType: 'application/vnd.google-apps.folder',
                trashed: false,
                webViewLink: 'https://drive.google.com/drive/folders/root-flat',
              },
            };
          }
          if (fileId === 'folder-video-35') {
            return {
              data: {
                id: 'folder-video-35',
                name: 'video 35',
                parents: ['root-flat'],
                trashed: false,
                webViewLink:
                  'https://drive.google.com/drive/folders/folder-video-35',
              },
            };
          }
          if (fileId === 'old-original-file-35') {
            return {
              data: {
                id: 'old-original-file-35',
                parents: ['folder-video-35'],
                trashed: false,
              },
            };
          }
          return { data: {} };
        },
      );

      driveFiles.list.mockResolvedValue({ data: { files: [] } });

      let uploadCounter = 0;
      driveFiles.create.mockImplementation(
        async ({
          requestBody,
        }: {
          requestBody: { name: string; mimeType?: string; parents?: string[] };
        }) => {
          if (requestBody.mimeType === 'application/vnd.google-apps.folder') {
            return {
              data: {
                id: 'folder-video-36',
                name: requestBody.name,
                webViewLink:
                  'https://drive.google.com/drive/folders/folder-video-36',
              },
            };
          }
          uploadCounter += 1;
          const fileId = `drive-file-${uploadCounter}`;
          return {
            data: {
              id: fileId,
              webViewLink: `https://drive.google.com/file/d/${fileId}/view`,
            },
          };
        },
      );

      await service.syncDeliverableToDrive(WORKSPACE_ID, DELIVERABLE_ID);

      // Must NOT rename older folder-video-35 or hijack old-original-file-35 from video 35
      expect(driveFiles.update).not.toHaveBeenCalled();

      const createCalls = driveFiles.create.mock.calls.map(
        (
          call: [
            {
              requestBody: {
                name: string;
                mimeType?: string;
                parents?: string[];
              };
            },
          ],
        ) => call[0].requestBody,
      );
      expect(createCalls).toEqual([
        {
          name: 'video 36',
          mimeType: 'application/vnd.google-apps.folder',
          parents: ['root-flat'],
        },
        {
          name: '1.mp4',
          parents: ['folder-video-36'],
        },
        {
          name: '2.mp4',
          parents: ['folder-video-36'],
        },
        {
          name: 'original.mp4',
          parents: ['folder-video-36'],
        },
      ]);

      const deliv = repos.get(DeliveryDeliverableEntity)!.store[0];
      expect(deliv.driveFolderId).toBe('folder-video-36');
      expect(deliv.driveSyncStatus).toBe('SYNCED');
      expect(deliv.driveWebUrl).toBe(
        'https://drive.google.com/drive/folders/folder-video-36',
      );

      const vars = repos.get(DeliveryVideoHookVariationEntity)!.store;
      expect(vars.map((v) => v.driveSyncStatus)).toEqual(['SYNCED', 'SYNCED']);
    });

    it('reuses existing deliverable.driveFolderId on retry when driveItemFolderName is omitted instead of creating duplicate folder', async () => {
      const { service, repos, driveFiles } = buildHarness({
        mappings: [
          {
            id: 'map-1',
            workspaceId: WORKSPACE_ID,
            companyId: COMPANY_ID,
            companyName: 'Acme',
            rootFolderId: 'root-flat',
            rootFolderName: 'Client Videos',
            rootFolderWebUrl:
              'https://drive.google.com/drive/folders/root-flat',
            monthStartDay: 1,
            monthFolderPatternOverride: null,
            monthFolderCache: {},
          },
        ],
        deliverables: [
          {
            id: DELIVERABLE_ID,
            workspaceId: WORKSPACE_ID,
            companyId: COMPANY_ID,
            projectId: PROJECT_ID,
            assetKind: 'VIDEO',
            serviceKey: 'AI Video',
            monthKey: '2026-12',
            sequenceNumber: 36,
            mimeType: 'video/mp4',
            storageKey: 'deliverables/original.mp4',
            storageState: 'LOCAL',
            hasVariations: true,
            driveFolderId: 'folder-video-36',
            driveFileId: null,
            mediaMeta: {
              driveTargetFolderId: 'root-flat',
              includeOriginalInVariationFolder: true,
            },
            driveSyncStatus: 'FAILED',
          },
        ],
        variations: [
          {
            id: 'var-1',
            workspaceId: WORKSPACE_ID,
            deliverableId: DELIVERABLE_ID,
            variationNumber: 1,
            renderStatus: 'READY',
            outputStorageKey: 'hooks/v1.mp4',
            storageState: 'LOCAL',
            driveFileId: null,
          },
        ],
      });

      driveFiles.get.mockImplementation(
        async ({ fileId }: { fileId: string }) => {
          if (fileId === 'root-flat') {
            return {
              data: {
                id: 'root-flat',
                name: 'Client Videos',
                mimeType: 'application/vnd.google-apps.folder',
                trashed: false,
                webViewLink: 'https://drive.google.com/drive/folders/root-flat',
              },
            };
          }
          if (fileId === 'folder-video-36') {
            return {
              data: {
                id: 'folder-video-36',
                name: 'video 36',
                parents: ['root-flat'],
                trashed: false,
                webViewLink:
                  'https://drive.google.com/drive/folders/folder-video-36',
              },
            };
          }
          return { data: {} };
        },
      );
      driveFiles.list.mockResolvedValue({ data: { files: [] } });
      driveFiles.create.mockResolvedValue({
        data: {
          id: 'uploaded-file',
          webViewLink: 'https://drive.google.com/file/d/uploaded-file/view',
        },
      });

      await service.syncDeliverableToDrive(WORKSPACE_ID, DELIVERABLE_ID);

      // Must NOT create a duplicate folder; uploads go directly into existing folder-video-36
      const createdFolders = driveFiles.create.mock.calls.filter(
        (call: [{ requestBody: { mimeType?: string } }]) =>
          call[0].requestBody.mimeType === 'application/vnd.google-apps.folder',
      );
      expect(createdFolders).toHaveLength(0);
      const deliv = repos.get(DeliveryDeliverableEntity)!.store[0];
      expect(deliv.driveFolderId).toBe('folder-video-36');
      expect(deliv.driveSyncStatus).toBe('SYNCED');
    });

    it('marks Drive sync FAILED instead of SYNCED when all hook variations failed rendering', async () => {
      const { service, repos, driveFiles } = buildHarness({
        deliverables: [
          {
            id: DELIVERABLE_ID,
            workspaceId: WORKSPACE_ID,
            companyId: COMPANY_ID,
            projectId: PROJECT_ID,
            assetKind: 'VIDEO',
            serviceKey: 'AI Video',
            monthKey: '2026-12',
            sequenceNumber: 36,
            mimeType: 'video/mp4',
            storageKey: 'deliverables/original.mp4',
            storageState: 'LOCAL',
            hasVariations: true,
            mediaMeta: { includeOriginalInVariationFolder: true },
            driveSyncStatus: 'QUEUED',
          },
        ],
        variations: [
          {
            id: 'var-1',
            workspaceId: WORKSPACE_ID,
            deliverableId: DELIVERABLE_ID,
            variationNumber: 1,
            renderStatus: 'FAILED',
            outputStorageKey: null,
          },
        ],
      });

      await service.syncDeliverableToDrive(WORKSPACE_ID, DELIVERABLE_ID);

      expect(driveFiles.create).not.toHaveBeenCalled();
      const deliv = repos.get(DeliveryDeliverableEntity)!.store[0];
      expect(deliv.driveSyncStatus).toBe('FAILED');
      expect(deliv.driveSyncError).toContain('No rendered hook variations');
    });
  });
});

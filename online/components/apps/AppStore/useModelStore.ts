import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { modelCatalog } from "components/apps/AppStore/catalogSource";
import {
  checkModelFitness,
  type ModelFitness,
} from "components/apps/AppStore/modelText";
import { chooseModel } from "utils/apps/modelConfig";
import {
  MODEL_LICENCE_IN_PART_ERROR_NAME,
  modelInstaller,
  type ModelInstallSnapshot,
} from "utils/apps/modelInstall";
import { type VerifiedModelPack } from "utils/apps/modelPack";
import {
  type InstalledModel,
  isModelInstalled,
  keptBytes,
  modelRecords,
  MODELS_CHANGED_EVENT,
} from "utils/apps/modelStore";
import { keyFingerprint } from "utils/apps/signature";
import {
  formatStorageSize,
  readBrowserFreeSpace,
} from "utils/apps/storageLimit";
import { setSetting, useSettings } from "utils/settings";


export type ModelRow = {
  listed: boolean;
  missing: number;
  pack: VerifiedModelPack;
  record?: InstalledModel;
};

export type LicenceSheet = {
  failed?: string;
  id: string;
  name: string;
  note?: string;
  text?: string;
};

export type ModelQuestion = { action: "cancel" | "remove"; id: string };

export type ModelStore = {
  ask: (question: ModelQuestion) => void;
  cancelQuestion: () => void;
  closeLicence: () => void;
  confirm: () => Promise<void>;
  dismissNotice: () => void;
  failed: boolean;
  fitness: ModelFitness;
  free?: number;
  install: (row: ModelRow, options?: { quiet?: boolean }) => Promise<void>;
  installState: ModelInstallSnapshot;
  keptTotal: number;
  leftOut: number;
  licence?: LicenceSheet;
  loading: boolean;
  notice?: string;
  pause: () => void;
  question?: ModelQuestion;
  rows: ModelRow[];
  showLicence: (row: ModelRow) => Promise<void>;
  use: (row: ModelRow) => void;
  usedId?: string;
};

const NO_INSTALL: ModelInstallSnapshot = {};

const packOf = ({
  manifest,
  publisherKey,
}: InstalledModel): VerifiedModelPack => ({
  fingerprint: keyFingerprint(publisherKey),
  manifest,
  publisherKey,
});

const useModelStore = (refreshKey = 0): ModelStore => {
  const installer = useMemo(() => modelInstaller(), []);
  const installState = useSyncExternalStore(
    installer.subscribe,
    installer.getSnapshot,
    () => NO_INSTALL
  );
  const [catalog, setCatalog] = useState<VerifiedModelPack[]>([]);
  const [failed, setFailed] = useState(false);
  const [leftOut, setLeftOut] = useState(0);
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<InstalledModel[]>([]);
  const [missing, setMissing] = useState<Record<string, number>>({});
  const [fitness, setFitness] = useState<ModelFitness>({ kind: "checking" });
  const [free, setFree] = useState<number>();
  const [notice, setNotice] = useState<string>();
  const [licence, setLicence] = useState<LicenceSheet>();
  const [question, setQuestion] = useState<ModelQuestion>();
  const mountedRef = useRef(true);
  const activeId = installState.active?.id;
  const { antModel } = useSettings();

  const readRecords = useCallback(async (): Promise<void> => {
    let read: InstalledModel[] = [];

    try {
      read = await modelRecords.list();
    } catch {
      // empty
    }

    const [left, gaps] = await Promise.all([
      readBrowserFreeSpace(),
      Promise.all(
        read.filter(isModelInstalled).map(async ({ id, manifest }) => {
          try {
            return [id, await installer.missingFiles(manifest)] as const;
          } catch {
            return [id, 0] as const;
          }
        })
      ),
    ]);

    if (mountedRef.current) {
      setRecords(read);
      setMissing(Object.fromEntries(gaps));
      setFree(left);
    }
  }, [installer]);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let current = true;

    setLoading(true);
    modelCatalog(refreshKey > 0).then(
      ({ failed: couldNotRead, leftOut: refused, models }) => {
        if (current && mountedRef.current) {
          setCatalog(models);
          setFailed(couldNotRead);
          setLeftOut(refused);
          setLoading(false);
        }
      }
    );

    return () => {
      current = false;
    };
  }, [refreshKey]);

  useEffect(() => {
    checkModelFitness().then((checked) => {
      if (mountedRef.current) setFitness(checked);
    });
  }, []);

  useEffect(() => {
    readRecords();
    window.addEventListener(MODELS_CHANGED_EVENT, readRecords);

    return () => window.removeEventListener(MODELS_CHANGED_EVENT, readRecords);
  }, [readRecords]);

  const rows = useMemo((): ModelRow[] => {
    const byId = new Map(records.map((record) => [record.id, record]));
    const listed = catalog.map((pack) => ({
      listed: true,
      missing: missing[pack.manifest.id] ?? 0,
      pack,
      record: byId.get(pack.manifest.id),
    }));
    const listedIds = new Set(catalog.map(({ manifest }) => manifest.id));
    const others = records
      .filter(({ id }) => !listedIds.has(id))
      .map((record) => ({
        listed: false,
        missing: missing[record.id] ?? 0,
        pack: packOf(record),
        record,
      }));

    return [...listed, ...others];
  }, [catalog, missing, records]);

  const keptTotal = useMemo(
    () => records.reduce((total, record) => total + keptBytes(record), 0),
    [records]
  );
  const usedId = useMemo(
    () => chooseModel(records.filter(isModelInstalled), antModel)?.id,
    [antModel, records]
  );
  const use = useCallback(({ pack: { manifest } }: ModelRow): void => {
    setSetting("antModel", manifest.id);
    setNotice(`Ant answers with ${manifest.name} now.`);
  }, []);

  const install = useCallback(
    async (
      { pack }: ModelRow,
      { quiet = false }: { quiet?: boolean } = {}
    ): Promise<void> => {
      setNotice(undefined);
      setQuestion(undefined);

      try {
        const outcome = await installer.install(pack);

        if (mountedRef.current && outcome === "installed" && !quiet) {
          setNotice(
            `${pack.manifest.name} is installed. Ant answers with it now.`
          );
        }
      } catch (error) {
        if (mountedRef.current) {
          setNotice(
            `${pack.manifest.name} could not be installed: ${(error as Error).message}.`
          );
        }
      }
    },
    [installer]
  );

  const pause = useCallback(() => installer.pause(), [installer]);

  const ask = useCallback((asked: ModelQuestion) => {
    setNotice(undefined);
    setQuestion(asked);
  }, []);

  const cancelQuestion = useCallback(() => setQuestion(undefined), []);

  const confirm = useCallback(async (): Promise<void> => {
    if (!question) return;

    const { action, id } = question;
    const name =
      rows.find(({ pack }) => pack.manifest.id === id)?.pack.manifest.name ??
      id;

    setQuestion(undefined);

    try {
      if (action === "remove") {
        const freed = await installer.remove(id);

        if (mountedRef.current) {
          setNotice(`${name} was removed: ${formatStorageSize(freed)} freed.`);
        }
      } else {
        const removed = await installer.cancel(id);

        if (mountedRef.current) {
          setNotice(
            `The install of ${name} was cancelled: ${formatStorageSize(removed)} removed.`
          );
        }
      }
    } catch (error) {
      if (mountedRef.current) {
        setNotice(
          `${name} could not be ${action === "remove" ? "removed" : "cancelled"}: ${(error as Error).message}.`
        );
      }
    }

    await readRecords();
  }, [installer, question, readRecords, rows]);

  const showLicence = useCallback(
    async ({ pack: { manifest } }: ModelRow): Promise<void> => {
      const sheet = { id: manifest.id, name: manifest.name };

      setLicence(sheet);

      let read: Pick<LicenceSheet, "failed" | "note" | "text">;

      try {
        read = { text: await installer.readLicence(manifest) };
      } catch (error) {
        const { message, name } = error as Error;

        read =
          name === MODEL_LICENCE_IN_PART_ERROR_NAME
            ? { note: `${message}.` }
            : { failed: message };
      }

      if (mountedRef.current) {
        setLicence((open) =>
          open?.id === sheet.id ? { ...sheet, ...read } : open
        );
      }
    },
    [installer]
  );

  const closeLicence = useCallback(() => setLicence(undefined), []);
  const dismissNotice = useCallback(() => setNotice(undefined), []);

  const runningRef = useRef(activeId);

  useEffect(() => {
    if (runningRef.current !== undefined && activeId === undefined) {
      readRecords();
    }
    runningRef.current = activeId;
  }, [activeId, readRecords]);

  return {
    ask,
    cancelQuestion,
    closeLicence,
    confirm,
    dismissNotice,
    failed,
    fitness,
    ...(free !== undefined && { free }),
    install,
    installState,
    keptTotal,
    leftOut,
    ...(licence && { licence }),
    loading,
    ...(notice && { notice }),
    pause,
    ...(question && { question }),
    rows,
    showLicence,
    use,
    ...(usedId !== undefined && { usedId }),
  };
};

export default useModelStore;

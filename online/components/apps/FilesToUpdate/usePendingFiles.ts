import { useSyncExternalStore } from "react";
import { sizeProblem } from "components/apps/AutonomiAddFile/functions";
import {
  changedFilesOf,
  type PendingFile,
  pendingSettled,
  pendingSnapshot,
  type PendingSnapshot,
  sameFiles,
  serverPendingSnapshot,
  subscribePending,
} from "utils/apps/pendingSync";


export const isUploadable = ({ size }: Pick<PendingFile, "size">): boolean =>
  !sizeProblem(size);

export const usePendingFiles = (): PendingSnapshot =>
  useSyncExternalStore(
    subscribePending,
    pendingSnapshot,
    serverPendingSnapshot
  );

let countedFiles: readonly PendingFile[] | undefined;
let counted = 0;

const uploadableCount = (): number => {
  const files = changedFilesOf(pendingSnapshot());

  if (files !== countedFiles) {
    countedFiles = files;
    counted = files.filter(isUploadable).length;
  }

  return counted;
};

const noCount = (): number => 0;

export const useFilesToUpdateCount = (): number =>
  useSyncExternalStore(subscribePending, uploadableCount, noCount);

let snapshotFrom: readonly PendingFile[] | undefined;
let snapshotPicked: readonly PendingFile[] = [];

export const filesForSnapshotOf = ({
  files,
}: Pick<PendingSnapshot, "files">): readonly PendingFile[] => {
  if (files !== snapshotFrom) {
    const picked = files.filter(isUploadable);

    snapshotFrom = files;
    if (!sameFiles(picked, snapshotPicked)) snapshotPicked = picked;
  }

  return snapshotPicked;
};

let leftOutFrom: readonly PendingFile[] | undefined;
let leftOutPicked: readonly PendingFile[] = [];

export const leftOutForSnapshotOf = ({
  leftOut,
}: Pick<PendingSnapshot, "leftOut">): readonly PendingFile[] => {
  if (leftOut !== leftOutFrom) {
    const picked = leftOut.filter(isUploadable);

    leftOutFrom = leftOut;
    if (!sameFiles(picked, leftOutPicked)) leftOutPicked = picked;
  }

  return leftOutPicked;
};

export type SnapshotUploads = {
  leftOut: readonly PendingFile[];
  toUpload: readonly PendingFile[];
};

export const LOOKING_FOR_SNAPSHOT_TEXT =
  "Looking for files not on the network…";

export const snapshotUploadsToOffer = async (): Promise<SnapshotUploads> => {
  await pendingSettled();

  const snapshot = pendingSnapshot();

  return {
    leftOut: leftOutForSnapshotOf(snapshot),
    toUpload: filesForSnapshotOf(snapshot),
  };
};

export const offersUploads = ({
  leftOut,
  toUpload,
}: SnapshotUploads): boolean => leftOut.length > 0 || toUpload.length > 0;

const removedCount = (): number => pendingSnapshot().removed.length;

export const useRemovedFilesCount = (): number =>
  useSyncExternalStore(subscribePending, removedCount, noCount);

export type { WorkspaceAdapter } from './adapter';
export { createIndexedDBAdapter, DATABASE_NAME, openDatabase, readWorkspace, writeBatch } from './indexeddb';
export {
  Batch, MAX_VERSIONS, applyBookPatch, defaultBook, emptyLibrary, initialWorkspace,
  serializeBatch, type BookPatch, type BookRecord, type Change, type StoredEntry, type StoredVersion, type Workspace,
} from './types';

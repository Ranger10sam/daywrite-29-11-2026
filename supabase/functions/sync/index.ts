import { authenticated, handler, HttpError, readJson } from '../_shared/http.ts';
import { syncSchema } from '../_shared/schemas.ts';

Deno.serve(handler(async request => {
  const { client } = await authenticated(request);
  const input = syncSchema.parse(await readJson(request, 524288));
  const results: unknown[] = [];
  // Local operation order is retained: parents precede child records. Each RPC
  // commits its record, change cursor and deduplication receipt atomically.
  for (const operation of input.operations) {
    const { data, error } = await client.rpc('apply_sync_operation', { p_op: operation });
    if (error) {
      if (error.code === '42501') throw new HttpError(403, 'The record is unavailable or immutable.');
      if (error.code === 'P0001') throw new HttpError(409, 'The active journey limit is reached. Archive a journey or refresh your subscription.');
      throw new HttpError(409, 'A queued change could not be applied. Its local copy has been preserved.');
    }
    results.push(data);
  }
  const { data, error } = await client.rpc('pull_sync_changes', { p_cursor: input.cursor });
  if (error) throw new HttpError(503, 'Cloud changes could not be read. Try syncing again.');
  return { results, ...data };
}));

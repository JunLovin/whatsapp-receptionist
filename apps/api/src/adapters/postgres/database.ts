import { NotFoundError, SlotUnavailableError } from '@receptionist/core';
import postgres from 'postgres';

export type Sql = postgres.Sql;

export function connect(url: string): Sql {
  return postgres(url, { transform: postgres.camel });
}

export function toDomainError(error: unknown): never {
  if (error instanceof postgres.PostgresError) {
    if (error.code === '23P01') throw new SlotUnavailableError(error.message);
    if (error.code === 'P0002') throw new NotFoundError(error.message);
    if (error.code === '22P02') throw new NotFoundError('No record matches that id.');
  }
  throw error;
}

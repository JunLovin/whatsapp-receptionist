export interface ErrorReporter {
  exception(error: Error): void;
  message(message: string): void;
}

export function createLog(report: ErrorReporter) {
  return (message: string, details?: unknown) => {
    if (details === undefined) console.error(message);
    else console.error(message, details);
    if (details instanceof Error) report.exception(details);
    else report.message(message);
  };
}

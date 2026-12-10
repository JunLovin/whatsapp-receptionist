import { loadConfig } from '../src/config.ts';
import { createContainer } from '../src/container.ts';
import { jobDependencies, runJobs } from '../src/jobs.ts';

const config = loadConfig();
const container = createContainer({ databaseUrl: config.databaseUrl });
const jobs = jobDependencies(config, container, console.log);

if (!jobs.reminders) console.log('Reminders are off: only the demo cleanup runs.');
await runJobs(jobs);
await container.close();
console.log('Jobs finished.');

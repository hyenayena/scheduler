import type {ModulePlugin} from '../../../src/api.js';
import {createSchedulerCommand} from './commands.js';
import {noopLog} from './deps/host.js';

const plugin: ModulePlugin = host => [createSchedulerCommand({dataDir: host.dataDir, cwd: host.build?.root?.path ?? process.cwd(), log: host.log ?? noopLog, events: host.events, ...(host.onDispose && {onDispose: host.onDispose})})];

export default plugin;

#!/usr/bin/env node
import { createCore } from '../core/index.js';

const core = createCore();
console.log(`configwhy ${core.version}`);

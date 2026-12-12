/** @fileoverview Single-use worker for a vanilla catalogue slice. */
import { parentPort, workerData } from 'node:worker_threads';
import { decodeBatch } from './parallelBlocks.js';

parentPort!.postMessage(decodeBatch(workerData));

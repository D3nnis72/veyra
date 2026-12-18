import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import {
  computeTodayCapacity,
  createBlock,
  createGoal,
  createProject,
  listBlocks,
  listGoals,
  listProjects,
  openVeyraDb,
  updateBlock,
} from '../src/index.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('block priority domain rules & suggestedOrder ranking', () => {
  it('defaults new blocks to normal, supports create/update/filter, and migrates legacy DBs additively', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-prio-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'veyra.db');

    // Create a legacy blocks table without a priority column
    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        color TEXT NOT NULL DEFAULT '#6E7280',
        icon TEXT,
        default_goal_id TEXT,
        is_pinned INTEGER NOT NULL DEFAULT 0,
        is_system INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        notion_url TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE TABLE blocks (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        goal_id TEXT,
        title TEXT NOT NULL,
        is_ops INTEGER NOT NULL DEFAULT 0,
        bucket TEXT NOT NULL DEFAULT 'inbox',
        scheduled_date TEXT,
        planned_start_at TEXT,
        planned_end_at TEXT,
        due_date TEXT,
        revisit_at TEXT,
        order_key TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'todo',
        carryover_count INTEGER NOT NULL DEFAULT 0,
        energy_signal TEXT,
        outcome_note TEXT,
        resume_note TEXT,
        auto_summary TEXT,
        recurrence_rule TEXT,
        series_id TEXT,
        notes TEXT NOT NULL DEFAULT '',
        external_links TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
    `);
    legacy.close();

    const veyraDb = openVeyraDb(dbPath);
    try {
      const normalBlk = createBlock(veyraDb, { title: 'Regular work' });
      const highBlk = createBlock(veyraDb, { title: 'Urgent unblock', priority: 'high' });
      const lowBlk = createBlock(veyraDb, { title: 'Nice to have', priority: 'low' });

      expect(normalBlk.priority).toBe('normal');
      expect(highBlk.priority).toBe('high');
      expect(lowBlk.priority).toBe('low');

      expect(listBlocks(veyraDb, { priority: 'high' }).map((b) => b.id)).toEqual([highBlk.id]);
      expect(listBlocks(veyraDb, { priority: 'low' }).map((b) => b.id)).toEqual([lowBlk.id]);

      const updated = updateBlock(veyraDb, normalBlk.id, { priority: 'high' });
      expect(updated.priority).toBe('high');
      expect(listBlocks(veyraDb, { priority: 'high' }).map((b) => b.id)).toEqual([
        normalBlk.id,
        highBlk.id,
      ]);
    } finally {
      veyraDb.close();
    }
  });

  it('ranks high above normal goal work, keeps hard commitments first with high tie-breaking, and sinks low below Ops', () => {
    const veyraDb = openVeyraDb(':memory:');
    try {
      const now = new Date('2026-11-30T09:00:00.000Z');
      const today = '2026-11-30';
      const goal = createGoal(veyraDb, { name: 'Ship Q4', kind: 'company' }, { now });
      const project = createProject(
        veyraDb,
        { name: 'Veyra', defaultGoalId: goal.id, weeklyTimeMinutes: 300 },
        { now },
      );

      // Deliberately insert in reverse priority order so orderKey alone would produce the opposite order
      const lowBlock = createBlock(
        veyraDb,
        { title: 'Low tidy', projectId: project.id, goalId: goal.id, bucket: 'scheduled', scheduledDate: today, priority: 'low' },
        { now },
      );
      const opsNormal = createBlock(
        veyraDb,
        { title: 'Normal Ops', projectId: project.id, isOps: true, bucket: 'scheduled', scheduledDate: today, priority: 'normal' },
        { now },
      );
      const goalNormal = createBlock(
        veyraDb,
        { title: 'Normal Goal', projectId: project.id, goalId: goal.id, bucket: 'scheduled', scheduledDate: today, priority: 'normal' },
        { now },
      );
      const highNonGoal = createBlock(
        veyraDb,
        { title: 'High Non-Goal', projectId: project.id, bucket: 'scheduled', scheduledDate: today, priority: 'high' },
        { now },
      );
      const dueNormal = createBlock(
        veyraDb,
        { title: 'Due Today Normal', projectId: project.id, bucket: 'scheduled', scheduledDate: today, dueDate: today, priority: 'normal' },
        { now },
      );
      const dueHigh = createBlock(
        veyraDb,
        { title: 'Due Today High', projectId: project.id, bucket: 'scheduled', scheduledDate: today, dueDate: today, priority: 'high' },
        { now },
      );

      const upNext = listBlocks(veyraDb, { bucket: 'scheduled', scheduledDate: today, status: 'todo' });
      const projects = listProjects(veyraDb, now, { includeArchived: true });
      const goals = listGoals(veyraDb, now);

      const capacity = computeTodayCapacity(veyraDb, {
        date: today,
        timezone: 'UTC',
        now,
        upNext,
        todayEvents: [],
        projects,
        goals,
      });

      expect(capacity.suggestedOrder.map((i) => i.blockId)).toEqual([
        dueHigh.id,
        dueNormal.id,
        highNonGoal.id,
        goalNormal.id,
        opsNormal.id,
        lowBlock.id,
      ]);

      expect(capacity.suggestedOrder[2].reason).toContain('High priority');
      expect(capacity.suggestedOrder[5].reason).toBe('Low priority');
    } finally {
      veyraDb.close();
    }
  });
});

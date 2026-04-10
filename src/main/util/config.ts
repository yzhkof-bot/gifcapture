import * as fs from 'fs';
import * as path from 'path';
import { app } from 'electron';
import type { AppConfig } from '../../shared/types';
import { DEFAULT_CONFIG } from '../../shared/constants';

function getConfigDir(): string {
  return path.join(app.getPath('home'), '.gifcapture');
}

function getConfigPath(): string {
  return path.join(getConfigDir(), 'config.json');
}

export function loadConfig(): AppConfig {
  const configPath = getConfigPath();

  if (!fs.existsSync(configPath)) {
    return createDefaultConfig();
  }

  try {
    const raw = fs.readFileSync(configPath, 'utf-8');
    const userConfig = JSON.parse(raw);
    return { ...createDefaultConfig(), ...userConfig };
  } catch {
    return createDefaultConfig();
  }
}

function createDefaultConfig(): AppConfig {
  const defaultOutputDir =
    process.platform === 'darwin'
      ? path.join(app.getPath('home'), 'Desktop')
      : app.getPath('pictures');

  return {
    ...DEFAULT_CONFIG,
    output: {
      ...DEFAULT_CONFIG.output,
      directory: defaultOutputDir,
    },
  };
}

export function ensureConfigDir(): void {
  const dir = getConfigDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function saveConfig(config: AppConfig): void {
  ensureConfigDir();
  fs.writeFileSync(getConfigPath(), JSON.stringify(config, null, 2));
}

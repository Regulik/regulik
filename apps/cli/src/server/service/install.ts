import type { FirewallPlan, WebPort } from "../domain/firewall.ts";
import {
  type Answers,
  type Configuration,
  type Field,
  missing,
  type Password,
  validate,
} from "../domain/configuration.ts";

export interface Host {
  inspect(): { answers: Answers; initialized: boolean } | { error: string };
  checkPorts(): { error: string } | undefined;
  firewall(): FirewallPlan;
  apply(
    config: Configuration,
    password: Password | undefined,
    ports: readonly WebPort[],
  ): Promise<void>;
}

export interface Questions {
  ask(field: Field): Promise<string>;
}

export interface InstallProgress {
  report(message: string, seconds?: number): void;
}

export interface InstallOptions {
  config?: string | undefined;
  interactive: boolean;
  progress: InstallProgress | undefined;
  skipFirewall: boolean;
}

export type Outcome = { error: string } | { url: string };

export interface Installer {
  install(options: InstallOptions): Promise<Outcome>;
}

export async function install(
  host: Host,
  prompts: Questions | undefined,
  skipFirewall = false,
): Promise<Outcome> {
  const state = host.inspect();
  if ("error" in state) return state;

  const answers = { ...state.answers };
  const required = missing(answers, state.initialized);
  if (!prompts && required.length) {
    return { error: "Missing installation fields: " + required.join(", ") };
  }

  if (prompts) {
    for (const field of required) answers[field] = await prompts.ask(field);
  }

  const plan = validate(answers, state.initialized);
  if ("error" in plan) return plan;

  const busy = host.checkPorts();
  if (busy) return busy;

  const firewall = skipFirewall ? { missing: [] } : host.firewall();
  if ("error" in firewall) return firewall;

  await host.apply(plan.config, plan.password, firewall.missing);
  return { url: "https://" + plan.config.deployHostname };
}

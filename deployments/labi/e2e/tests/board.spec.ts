// Labi modification: browser E2E for drag-to-prioritize and multi-select on the board (TASK-040). See LABI-CHANGES.md.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { as, shot, SLUG } from "./helpers";

const NAMES = ["Tarefa A", "Tarefa B", "Tarefa C", "Tarefa D"];
type TProject = { id: string; todo: string; inProgress: string; issues: Record<string, string>; bruno: string };
let project: TProject;

async function api<T>(p: Page, method: "get" | "post" | "patch", url: string, data?: unknown): Promise<T> {
  const { csrf_token } = await (await p.request.get("/auth/get-csrf-token/")).json();
  const res = await p.request[method](url, {
    data,
    headers: { "X-CSRFToken": csrf_token, Referer: "http://localhost/" },
  });
  expect(res.ok(), `${method.toUpperCase()} ${url} -> ${res.status()} ${await res.text()}`).toBeTruthy();
  return (await res.json()) as T;
}

/** Ana's project with 4 work items in "Todo" (created in order, so A is on top) and Bruno as member. */
async function createProject(ana: Page): Promise<TProject> {
  const base = `/api/workspaces/${SLUG}`;
  const { id } = await api<{ id: string }>(ana, "post", `${base}/projects/`, {
    name: "Quadro E2E",
    identifier: "QUADRO",
    network: 2,
  });
  const states = await api<{ id: string; name: string }[]>(ana, "get", `${base}/projects/${id}/states/`);
  const stateId = (name: string) => states.find((s) => s.name === name)!.id;
  const members = await api<{ member: { id: string; email: string } }[]>(ana, "get", `${base}/members/`);
  const bruno = members.find((m) => m.member.email.startsWith("bruno."))!.member.id;
  await api(ana, "post", `${base}/projects/${id}/members/`, { members: [{ member_id: bruno, role: 15 }] });
  const issues: Record<string, string> = {};
  for (const name of NAMES) {
    // one at a time on purpose: creation order is the initial manual order (A on top)
    // oxlint-disable-next-line eslint/no-await-in-loop
    const issue = await api<{ id: string }>(ana, "post", `${base}/projects/${id}/issues/`, {
      name,
      state_id: stateId("Todo"),
    });
    issues[name] = issue.id;
  }
  return { id, todo: stateId("Todo"), inProgress: stateId("In Progress"), issues, bruno };
}

const boardUrl = (p: TProject) => `/${SLUG}/projects/${p.id}/issues/`;
const column = (p: Page, stateId: string) => p.locator(`[id="${stateId}__null"]`);
const card = (scope: Page | Locator, name: string) => scope.locator("a[data-labi-select-id]").filter({ hasText: name });
const openSlot = (p: Page) => p.locator('[data-labi-drop-slot="open"]');

/** Names in the order they are on screen (Kanban cards or list rows). */
async function order(scope: Locator, selector: string) {
  const texts = await scope.locator(selector).allInnerTexts();
  return texts.map((t) => t.match(/Tarefa [A-D]/)?.[0]).filter(Boolean);
}

/** Native drag with the mouse; `whileOver` runs with the item still in the air. */
async function drag(p: Page, from: Locator, to: { x: number; y: number }, whileOver?: () => Promise<void>) {
  const box = (await from.boundingBox())!;
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width / 2 + 8, box.y + box.height / 2 + 8, { steps: 4 });
  await p.mouse.move(to.x, to.y, { steps: 20 });
  if (whileOver) await whileOver();
  await p.mouse.up();
}

test("Quadro: ordem manual por padrão, espaço animado mostra onde cai e a ordem fica salva", async ({ browser }) => {
  const ana = await as(browser, "ana");
  await ana.goto(`/${SLUG}/`);
  project = await createProject(ana);
  await ana.goto(boardUrl(project));
  const todo = column(ana, project.todo);
  await expect(card(todo, "Tarefa D")).toBeVisible({ timeout: 30_000 });
  expect(await order(todo, "a[data-labi-select-id]")).toEqual(NAMES);
  await shot(ana, "quadro-01-antes");

  const top = (await card(todo, "Tarefa A").boundingBox())!;
  await drag(ana, card(todo, "Tarefa D"), { x: top.x + top.width / 2, y: top.y + 6 }, async () => {
    await expect(openSlot(ana)).toHaveCount(1);
    await ana.waitForTimeout(250); // opening animation (150 ms) finished
    const slot = (await openSlot(ana).boundingBox())!;
    const aNow = (await card(todo, "Tarefa A").boundingBox())!;
    expect(slot.height, "espaço do tamanho do cartão arrastado").toBeGreaterThan(top.height * 0.6);
    expect(slot.y + slot.height, "espaço logo acima da Tarefa A").toBeLessThanOrEqual(aNow.y + 1);
    expect(aNow.y, "a Tarefa A desceu para abrir espaço").toBeGreaterThan(top.y + top.height * 0.6);
    await shot(ana, "quadro-02-arrastando-espaco-aberto");
  });
  await expect(openSlot(ana)).toHaveCount(0);
  await expect
    .poll(() => order(todo, "a[data-labi-select-id]"))
    .toEqual(["Tarefa D", "Tarefa A", "Tarefa B", "Tarefa C"]);
  await shot(ana, "quadro-03-depois-de-soltar");

  // below the last card, and dropping a card on itself changes nothing
  const last = (await card(todo, "Tarefa C").boundingBox())!;
  await drag(ana, card(todo, "Tarefa A"), { x: last.x + last.width / 2, y: last.y + last.height - 6 });
  await expect
    .poll(() => order(todo, "a[data-labi-select-id]"))
    .toEqual(["Tarefa D", "Tarefa B", "Tarefa C", "Tarefa A"]);
  const self = (await card(todo, "Tarefa B").boundingBox())!;
  await drag(ana, card(todo, "Tarefa B"), { x: self.x + self.width / 2, y: self.y + self.height / 2 + 4 }, async () => {
    await ana.waitForTimeout(250);
    await expect(openSlot(ana), "sem espaço sobre o próprio cartão").toHaveCount(0);
  });
  await ana.waitForTimeout(500);
  // right below itself (top of the next card) is the same place: no gap, nothing changes
  const next = (await card(todo, "Tarefa C").boundingBox())!;
  await drag(ana, card(todo, "Tarefa B"), { x: next.x + next.width / 2, y: next.y + 6 }, async () => {
    await ana.waitForTimeout(250);
    await expect(openSlot(ana), "sem espaço logo abaixo do próprio cartão").toHaveCount(0);
    await shot(ana, "quadro-04-mesmo-lugar-sem-espaco");
  });
  await ana.waitForTimeout(500);
  expect(await order(todo, "a[data-labi-select-id]")).toEqual(["Tarefa D", "Tarefa B", "Tarefa C", "Tarefa A"]);

  await ana.reload();
  await expect(card(todo, "Tarefa D")).toBeVisible({ timeout: 30_000 });
  expect(await order(todo, "a[data-labi-select-id]"), "ordem salva no servidor").toEqual([
    "Tarefa D",
    "Tarefa B",
    "Tarefa C",
    "Tarefa A",
  ]);
});

test("Lista: o mesmo arrastar com espaço animado", async ({ browser }) => {
  const ana = await as(browser, "ana");
  await ana.goto(`/${SLUG}/`);
  await api(ana, "patch", `/api/workspaces/${SLUG}/projects/${project.id}/user-properties/`, {
    display_filters: { layout: "list", group_by: "state", order_by: "sort_order" },
  });
  await ana.goto(boardUrl(project));
  const rows = ana.locator("main");
  const row = (name: string) => rows.locator('a[id^="issue-"]').filter({ hasText: name });
  await expect(row("Tarefa A")).toBeVisible({ timeout: 30_000 });
  expect(await order(rows, 'a[id^="issue-"]')).toEqual(["Tarefa D", "Tarefa B", "Tarefa C", "Tarefa A"]);

  const first = (await row("Tarefa D").boundingBox())!;
  await drag(ana, row("Tarefa C"), { x: first.x + first.width / 2, y: first.y + 6 }, async () => {
    await expect(openSlot(ana)).toHaveCount(1);
    await ana.waitForTimeout(250);
    await shot(ana, "lista-01-arrastando-espaco-aberto");
  });
  await expect.poll(() => order(rows, 'a[id^="issue-"]')).toEqual(["Tarefa C", "Tarefa D", "Tarefa B", "Tarefa A"]);
  await shot(ana, "lista-02-depois-de-soltar");

  // the case from the screenshot: a row over the top of the row right below it opens no gap
  const below = (await row("Tarefa D").boundingBox())!;
  await drag(ana, row("Tarefa C"), { x: below.x + below.width / 2, y: below.y + 6 }, async () => {
    await ana.waitForTimeout(250);
    await expect(openSlot(ana), "sem espaço logo abaixo da própria linha").toHaveCount(0);
  });
  await ana.waitForTimeout(500);
  expect(await order(rows, 'a[id^="issue-"]')).toEqual(["Tarefa C", "Tarefa D", "Tarefa B", "Tarefa A"]);

  await api(ana, "patch", `/api/workspaces/${SLUG}/projects/${project.id}/user-properties/`, {
    display_filters: { layout: "kanban", group_by: "state", order_by: "sort_order" },
  });
});

test("Seleção: caixinha, Shift+clique, caixa com o mouse e ações em massa", async ({ browser }) => {
  const ana = await as(browser, "ana");
  await ana.goto(boardUrl(project));
  const todo = column(ana, project.todo);
  const bar = ana.getByRole("toolbar", { name: "Ações para as tarefas selecionadas" });
  await expect(card(todo, "Tarefa A")).toBeVisible({ timeout: 30_000 });

  // checkbox on hover, then Shift+click selects the range
  await card(todo, "Tarefa C").hover();
  await card(todo, "Tarefa C").getByRole("checkbox").click();
  await expect(bar).toContainText("1 selecionada");
  // on screen now: C, D, B, A (the list test put C on top), so C..B is three cards
  await card(todo, "Tarefa B").click({ modifiers: ["Shift"] });
  await expect(bar).toContainText("3 selecionadas");
  await expect(ana.getByRole("dialog")).toHaveCount(0); // Shift+click selected instead of opening the item
  await shot(ana, "selecao-01-caixinha-e-shift");
  await ana.keyboard.press("Escape");
  await expect(bar).toBeHidden();

  // box selection from the empty column area up over the cards
  const cards = todo.locator("a[data-labi-select-id]");
  const firstBox = (await cards.first().boundingBox())!;
  const lastBox = (await cards.last().boundingBox())!;
  const start = { x: firstBox.x + 12, y: lastBox.y + lastBox.height + 60 };
  await ana.mouse.move(start.x, start.y);
  await ana.mouse.down();
  await ana.mouse.move(start.x + 40, firstBox.y + 10, { steps: 15 });
  await expect(ana.locator("[data-labi-lasso]")).toBeVisible();
  await expect(bar).toContainText("4 selecionadas");
  await shot(ana, "selecao-02-caixa-com-o-mouse");
  await ana.mouse.up();
  await expect(ana.locator("[data-labi-lasso]")).toHaveCount(0);

  // bulk: assign everything to Bruno, then move everything to "In Progress"
  await bar
    .getByRole("button", { name: /Atribuir a/ })
    .first()
    .click();
  await ana.getByRole("option", { name: /bruno/i }).click();
  await expect(ana.getByText("4 tarefas atualizadas")).toBeVisible();
  await bar
    .getByRole("button", { name: /Mover para/ })
    .first()
    .click();
  await ana.getByRole("option", { name: /In Progress/ }).click();
  await expect(card(column(ana, project.inProgress), "Tarefa A")).toBeVisible();
  await expect(todo.locator("a[data-labi-select-id]")).toHaveCount(0);
  await shot(ana, "selecao-03-movidas-em-massa");

  const saved = await Promise.all(
    Object.entries(project.issues).map(async ([name, id]) => ({
      name,
      issue: await api<{ state_id: string; assignee_ids: string[] }>(
        ana,
        "get",
        `/api/workspaces/${SLUG}/projects/${project.id}/issues/${id}/`
      ),
    }))
  );
  for (const { name, issue } of saved) {
    expect(issue.state_id, `${name} no novo estado`).toBe(project.inProgress);
    expect(issue.assignee_ids, `${name} com Bruno`).toEqual([project.bruno]);
  }
});

# SCALABILITY.md — Guia de Expansão (Andar 2 ao Andar 100)

Este projeto foi arquitetado em modelo **estritamente orientado a dados (Data-Driven)** para permitir a expansão de novos andares, inimigos, chefes multi-fase, itens, ramos de habilidades e lore sem precisar reescrever o núcleo da engine Phaser 3.

---

## 1. Como Adicionar o Andar 2 (e Seguintes)

1. **Defina o novo Andar em `src/data/floors.json`:**
   - Adicione um novo objeto `FloorDefinition` (`floorNumber: 2`, `name`, `theme`, `safeTownZoneId`, `bossId`, `bossZoneId`, `zones`, `shortcuts`, `loreTriggers`).
   - Todas as zonas, armadilhas, alavancas de atalho, paredes destrutíveis e spawns são lidos dinamicamente a partir desse JSON.
2. **Adicione os novos Inimigos em `src/data/enemies.json`:**
   - Crie novas entradas `EnemyDefinition` com `floor: 2`, atributos escalados conforme a Seção 2.4 do [GDD.md](file:///home/antigravity/MateusKrelling/anime-dungeoncrawler/GDD.md), e `spriteAssetId` em kebab-case.
3. **Adicione o Chefe Multi-Fase em `src/data/bosses.json`:**
   - Crie uma entrada `BossDefinition` com `floor: 2`, `totalBars` (ex.: `4` barras empilhadas no Andar 2), `phases[]` e `lastAttackBonusItemId`.
4. **Adicione Novos Itens & Equipamentos em `src/data/items.json`:**
   - Crie armas, armaduras, acessórios e materiais de forja do novo andar; a `EconomySystem` e a `RpgMenuOverlay` reconhecem automaticamente novos itens por `category` e `rarity`.
5. **Adicione Lore & NPCs em `src/data/lore.json`:**
   - Adicione diálogos de NPCs da nova Cidade Segura e diários dos corredores do Andar 2.

---

## 2. Como Expandir a Árvore de Habilidades Gigante

- Edite apenas `src/data/skills.json` adicionando novos objetos `SkillNode`:
  - `id` único em kebab-case.
  - `prerequisites` apontando para IDs existentes (o `SkillTreeEngine` valida automaticamente contra ciclos e referências quebradas).
  - `position: { x, y }` mantendo distância mínima de `130px` de nós vizinhos.
  - `modifiers[]` usando os stats suportados por `SkillTreeEngine.computeSkillBonuses()`.
- O `SkillTreeOverlay` renderiza automaticamente novos nós, arestas, filtros e destaque de caminhos sem alterar código TypeScript.

---

## 3. Pipeline de Novos Assets (`MateusKrelling/criador-assets-jogos`)

Para cada novo sprite, tileset, chefe, ícone ou VFX do Andar 2+:
1. Crie `assets-src/anime-dungeoncrawler/<subcategoria>/<id>.asset.js` seguindo `AI_AGENT_GUIDE.md`.
2. Faça commit na branch `main` de `MateusKrelling/criador-assets-jogos`.
3. Confirme `status: "success" | "rendered" | "cached"` em `https://mateuskrelling.github.io/criador-assets-jogos/build-report.json`.
4. Execute `node scripts/sync-assets.mjs` na raiz do jogo — o script baixa os artefatos compilados para `public/assets/<subcategoria>/<id>/` e atualiza `public/assets/manifest.json` para execução 100% offline.
5. `BootScene` carrega e registra todas as animações (`<id>:loop`) automaticamente.

---

## 4. Verificação Automatizada antes de cada Release

```bash
npx tsc --noEmit
node --test tests/*.test.ts
npm run build
```

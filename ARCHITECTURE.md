# ARCHITECTURE.md — Arquitetura Técnica e Contratos Multi-Agente

Este documento define a arquitetura modular do **anime-dungeoncrawler** (TypeScript `strict` + Vite + Phaser 3), os contratos compartilhados entre subagentes e o fluxo offline de carregamento de assets validados do framework `MateusKrelling/criador-assets-jogos`.

---

## 1. Visão Geral da Estrutura de Pastas

```text
anime-dungeoncrawler/
├── GDD.md                          # Game Design Document & Manifesto de Assets (agent-game-designer)
├── ARCHITECTURE.md                 # Este documento (agent-orchestrator)
├── index.html                      # Container do Canvas Phaser + #hud-root (UI holográfica VRMMO)
├── package.json                    # Dependências: phaser, vite, typescript
├── tsconfig.json                   # TypeScript strict + path alias @/*
├── vite.config.ts                  # Build offline-first (base: './')
├── public/
│   └── assets/
│       ├── manifest.json           # Manifesto offline de todos os assets validados no criador-assets-jogos
│       ├── personagens/            # Spritesheets e PNGs validados do protagonista e NPCs
│       ├── inimigos/               # Inimigos comuns e elite
│       ├── chefes/                 # Chefes de andar
│       ├── cenario/                # Tilesets, paredes, portas, armadilhas, props
│       ├── ui/                     # Ícones da árvore de habilidades, retratos anime, HUD
│       ├── itens/                  # Armas, armaduras, cristais, materiais
│       └── vfx/                    # Sword Skills, faíscas de parry, impactos, estilhaçamento
└── src/
    ├── main.ts                     # Bootstrap da instância Phaser.Game
    ├── types/                      # Contratos TypeScript compartilhados entre todos os agentes
    │   ├── assets.ts               # Schema de AssetManifest e AssetEntry
    │   ├── combat.ts               # Atributos, hitboxes, Sword Skills, Parry, dano, estados
    │   ├── skills.ts               # Grafo da Árvore de Habilidades Gigante
    │   ├── entities.ts             # Inimigos, Chefes multi-fase, NPCs
    │   ├── items.ts                # Equipamentos, consumíveis, forja
    │   ├── dungeon.ts              # Andares, zonas, salas secretas, atalhos, armadilhas, lore
    │   └── save.ts                 # Slots de save offline (Lethal Standard & Aincrad Hardcore)
    ├── data/                       # Conteúdo orientado a dados (JSON puro, zero lógica de engine)
    │   ├── skills.json
    │   ├── enemies.json
    │   ├── bosses.json
    │   ├── items.json
    │   ├── floors.json
    │   └── lore.json
    └── game/
        ├── AssetLoader.ts          # Leitor offline de public/assets/manifest.json para Phaser
        ├── events/
        │   └── EventBus.ts         # Barramento tipado entre cenas Phaser e camada HUD HTML/CSS
        ├── scenes/
        │   ├── BootScene.ts        # Carrega manifest.json e todos os spritesheets/imagens offline
        │   ├── TitleScene.ts       # Tela inicial VRMMO / preview do protagonista validado
        │   ├── CombatScene.ts      # (Fase 1+) Combate letal, câmera, partículas, IA
        │   └── DungeonScene.ts     # (Fase 3+) Exploração de andares, cidade segura e chefes
        ├── systems/                # (Fases 1-4) Motores desacoplados da cena
        │   ├── CombatFormulas.ts   # Fórmulas puras testáveis (dano, crítico, postura, parry)
        │   ├── SkillTreeEngine.ts  # Resolução de grafo, pré-requisitos e modificadores passivos
        │   └── SaveManager.ts      # Persistência offline (IndexedDB/LocalStorage + JSON export/import)
        └── ui/                     # (Fases 1-4) Camada HTML/CSS holográfica VRMMO
```

---

## 2. Pipeline Obrigatório de Assets (`criador-assets-jogos`)

1. **Criação (`agent-art-characters`, `agent-art-environment-ui`, `agent-art-vfx-validator`):**
   - Cada asset é escrito como ES Module determinístico em `assets-src/anime-dungeoncrawler/<subcategoria>/<id>.asset.js` seguindo `AI_AGENT_GUIDE.md`.
2. **Publicação e Validação (`agent-art-vfx-validator`):**
   - Commit direto na branch `main` de `MateusKrelling/criador-assets-jogos` via GitHub REST API.
   - Monitoramento do workflow `.github/workflows/build-and-deploy.yml` até conclusão.
   - Validação obrigatória em `https://mateuskrelling.github.io/criador-assets-jogos/build-report.json` (`status: "rendered" | "cached"`, `failed === 0`).
3. **Empacotamento Offline (`public/assets/`):**
   - Download dos arquivos compilados (`<id>.spritesheet.png`, `<id>.spritesheet.json`, `<id>.png`) a partir de `catalog.json` para `public/assets/<subcategoria>/<id>/`.
   - Registro em `public/assets/manifest.json` para carregamento 100% offline via `AssetLoader.ts`.

---

## 3. Contratos Entre Agentes

| Agente | Diretórios / Arquivos que Possui | Contratos que Consome | Contratos que Entrega |
| :--- | :--- | :--- | :--- |
| `agent-orchestrator` | `ARCHITECTURE.md`, `src/types/*`, `src/main.ts`, `src/game/AssetLoader.ts`, `src/game/events/EventBus.ts` | `GDD.md`, relatórios dos agentes | Interfaces TS, integração entre cenas, aprovação de fases |
| `agent-game-designer` | `GDD.md` | Diretrizes do projeto | Fórmulas, balanceamento, lore, 40+ skills, Andar 1, Manifesto de Assets |
| `agent-art-characters` | Scripts `personagens/*`, `inimigos/*`, `chefes/*` | Manifesto no `GDD.md`, `AI_AGENT_GUIDE.md` | Scripts `*.asset.js` de personagens/monstros/chefes |
| `agent-art-environment-ui` | Scripts `cenario/*`, `ui/*`, `itens/*` | Manifesto no `GDD.md`, `AI_AGENT_GUIDE.md` | Scripts `*.asset.js` de tilesets, props, ícones e HUD |
| `agent-art-vfx-validator` | Scripts `vfx/*`, `public/assets/**`, `public/assets/manifest.json` | Scripts `*.asset.js` dos artistas | Assets validados no `build-report.json` e baixados offline |
| `agent-combat-engine` | `src/game/scenes/CombatScene.ts`, `src/game/systems/CombatFormulas.ts`, IA e Chefes | `src/types/combat.ts`, `src/types/entities.ts`, `public/assets/manifest.json` | Combate letal, Sword Skills, Parry, hitstop, Boss multi-fase |
| `agent-rpg-systems` | `src/data/*.json`, `src/game/systems/SkillTreeEngine.ts`, `SaveManager.ts`, UI Skill Tree/Inventário | `src/types/skills.ts`, `src/types/items.ts`, `src/types/save.ts` | Árvore de habilidades 40+ nós, economia, forja, bestiário, save offline |
| `agent-dungeon-builder` | `src/game/scenes/DungeonScene.ts`, mapas e triggers em `src/data/floors.json` e `lore.json` | `src/types/dungeon.ts`, tilesets validados | Andar 1 denso, cidade segura, atalhos, armadilhas, sala do chefe |
| `agent-qa-build` | Scripts de verificação / testes unitários | Todo o repositório | `tsc --noEmit`, `vite build`, integridade de assets/JSON, testes de fórmulas |

---

## 4. Fluxo de Boot e Eventos Offline

1. `BootScene` carrega `public/assets/manifest.json`.
2. Para cada entrada em `manifest.assets`:
   - Se `animated === true`, registra via `this.load.spritesheet(entry.id, entry.spritesheetPath, { frameWidth: entry.frameWidth, frameHeight: entry.frameHeight })`.
   - Se `animated === false`, registra via `this.load.image(entry.id, entry.imagePath)`.
3. Após o carregamento, `BootScene` cria automaticamente as animações Phaser (`<id>:loop`) para todos os spritesheets animados e transiciona para `TitleScene`.
4. Comunicação Phaser ↔ HUD HTML/CSS ocorre exclusivamente pelo `EventBus` tipado (`src/game/events/EventBus.ts`), evitando acoplamento direto entre DOM e game loop.

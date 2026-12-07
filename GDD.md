# GDD — AETHELGARD: A Torre das Cem Lâminas

> **Versão:** 1.0  
> **Gênero:** Action Dungeon Crawler 2D Top-Down (3/4) — Offline, Altamente Letal  
> **Estética:** Anime Cel-Shaded / Fantasia Medieval-Futurista (inspirada no arco de *Aincrad — Sword Art Online, Temporada 1*)  
> **Plataforma-alvo:** Web Desktop (HTML5 Canvas / TypeScript / Vite — 60 FPS fixos, suporte a Teclado+Mouse e Gamepad)

---

## Sumário

1. [Conceito, Título & Lore Central da Torre](#1-conceito-título--lore-central-da-torre)
2. [Atributos, Fórmulas Matemáticas & Balanceamento da Letalidade](#2-atributos-fórmulas-matemáticas--balanceamento-da-letalidade)
3. [Regras Completas de Combate](#3-regras-completas-de-combate)
4. [Arquitetura da Árvore de Habilidades Gigante](#4-arquitetura-da-árvore-de-habilidades-gigante)
5. [Design Detalhado do Andar 1 — Pradaria de Pedra & Catacumbas de Valbanna](#5-design-detalhado-do-andar-1--pradaria-de-pedra--catacumbas-de-valbanna)
6. [Manifesto de Assets (`ASSET_MANIFEST`)](#6-manifesto-de-assets-asset_manifest)

---

## 1. Conceito, Título & Lore Central da Torre

### 1.1 Título & Pitch

**Título:** *AETHELGARD: A Torre das Cem Lâminas*  
**High Concept:** Um dungeon crawler 2D denso, offline e implacável onde cada golpe conta. Preso em um castelo flutuante de 100 andares sem botão de logout, o jogador domina *Parries Perfeitos*, *Sword Skills* de alto risco e uma árvore de habilidades massiva para sobreviver a corredores repletos de armadilhas e derrotar chefes multi-fase em busca da liberdade.

### 1.2 Premissa & Lore Central

No dia do lançamento oficial de **Aethelgard Online**, o primeiro VRMMORPG de imersão total construído sobre o motor neural *AetherLink*, dez mil jogadores despertaram na Praça Central do 1º Andar. Minutos após a abertura dos portões, o céu sobre o castelo flutuante tingiu-se de carmesim e uma cúpula geométrica — a **Lacrima Aeterna** — selou toda a estrutura.

A voz do Arquiteto do Sistema ecoou pela praça anunciando as três leis irrevogáveis da Torre:

1. **O botão de logout foi removido.** Nenhum jogador pode desconectar por vontade própria.
2. **A morte no jogo é definitiva.** Quando a barra de HP de um jogador atinge zero, seu avatar se estilhaça em fragmentos poligonais e sua mente sofre a desconexão fatal (representada no jogo pelo **Modo Aincrad / Permadeath**, com alternativa punitiva no **Modo Lethal Standard**).
3. **A única saída é o topo.** Apenas a derrota do Guardião do 100º Andar desativará a *Lacrima Aeterna* e libertará todos os sobreviventes.

Cada andar de Aethelgard é um bioma autocontido com uma **Cidade Segura** (protegida por uma barreira *Anti-Dano* onde nenhum ataque funciona), campos abertos e um **Labirinto do Andar** culminando na **Câmara do Chefe**. Derrotar o Chefe ativa o **Portal de Ascensão** na Cidade Segura, liberando o próximo andar para toda a comunidade presa na torre.

### 1.3 Facções de Sobreviventes

- **A Vanguard (Linha de Frente):** Guildas de assalto organizadas que treinam em ritmo militar, mapeiam salas de chefe e arriscam a própria vida para abrir o próximo andar. Valorizam disciplina, leitura de padrões e trabalho em equipe (ou respeito silencioso aos *Jogadores Solo* de alto nível).
- **Coletores de Relíquias (Scavengers):** Batedores independentes e mercadores de informação. Vendem mapas de salas secretas, localizações de armadilhas e cristais raros em troca de *Col*. São pragmáticos e raramente lutam batalhas que não podem vencer.
- **Guilda dos Forjadores de Ferroluz:** Artesãos que escolheram permanecer nas Cidades Seguras dominando as árvores de Forja, Refino e Alquimia. Sem suas lâminas temperadas e armaduras reforçadas, a Vanguard não sobreviveria além dos primeiros andares.

### 1.4 Economia & Cristais Táticos

- **Moeda Oficial — `Col`:** Fragmentos metálicos hexagonais com brilho azul-prateado derrubados por monstros e baús. Usados para comprar equipamentos, refinar armas, adquirir cristais e destravar rumores no Quadro da Cidade.
- **Raridade de Equipamentos:**
  - `common` (Branco/Cinza) — Equipamento de loja ou drop básico.
  - `uncommon` (Verde Esmeralda) — Drop de inimigos com 1 afixo passivo.
  - `rare` (Azul Ciano) — Drop de Elites/Salas Secretas com 2 afixos.
  - `epic` (Violeta) — Forja avançada ou baú selado com efeito único.
  - `relic` (Dourado/Carmesim) — **Last Attack Bonus** exclusivo de Chefes de Andar.
- **Sistema de Cristais:** Itens consumíveis de ativação instantânea (estilo SAO — estilhaçar o cristal na mão libera seu efeito em 120ms):
  - **Cristal de Cura (`item-healing-crystal`):** Restaura HP instantaneamente (com cooldown tático para evitar spam infinito).
  - **Cristal de Antídoto (`item-antidote-crystal`):** Purifica Sangramento, Veneno e Lentidão imediatamente.
  - **Cristal de Teleporte (`item-teleport-crystal`):** Canaliza 1.5s e teleporta o jogador de volta à Praça da Fonte da Cidade Segura. **Bloqueado em Câmaras de Chefe e Salas de Emboscada Seladas** (zonas *Anti-Cristal*).

---

## 2. Atributos, Fórmulas Matemáticas & Balanceamento da Letalidade

### 2.1 Atributos Base

Ao subir de nível, o jogador recebe **+3 Pontos de Atributo** para distribuir livremente e **+1 Ponto de Habilidade** para a Árvore de Habilidades.

| Sigla | Nome | Valor Inicial (Nv. 1) | Papel Principal |
| :--- | :--- | :---: | :--- |
| `VIT` | Vitalidade | 10 | Aumenta `MaxHP`, `Poise` e resistência a Sangramento/Veneno. |
| `STR` | Força | 10 | Aumenta `ATK` físico (espadas, machados, lanças) e dano de quebra de postura. |
| `DEX` | Destreza | 10 | Aumenta `CritRate`, `CritMult`, precisão de *Sword Skills* e escalonamento de rapieiras/adagas. |
| `AGI` | Agilidade | 10 | Aumenta `MaxStamina`, `MoveSpeed` e reduz o *recovery* de ataques leves. |
| `FOC` | Foco | 10 | Aumenta `MaxSP`, regeneração de SP e dano adicional de *Sword Skills*. |
| `RES` | Resistência | 8 | Aumenta `DEF` base, mitigação de dano elemental/choque e reduz custo de Stamina ao bloquear. |

### 2.2 Atributos Derivados & Equações Exatas

Todas as fórmulas abaixo são executadas em ponto flutuante e arredondadas (`Math.floor`) apenas na exibição de UI e aplicação final de dano (com dano mínimo sempre `>= 1`).

```ts
// --- 1. ATRIBUTOS DERIVADOS ---
MaxHP      = 120 + (VIT * 18) + (Level * 12) + EquipHP
MaxStamina = 80  + (AGI * 4)  + (VIT * 2)    + EquipStamina
MaxSP      = 60  + (FOC * 6)  + (Level * 4)  + EquipSP

// Escalonamento de ATK depende da arma equipada (ex.: Espada 1M = 0.7 STR + 0.3 DEX)
WeaponStatBonus = (STR * Weapon.strScale) + (DEX * Weapon.dexScale)
ATK        = Math.floor(Weapon.baseAtk + (WeaponStatBonus * 1.8) + (Level * 1.5))

DEF        = Math.floor((RES * 2.0) + (VIT * 0.5) + ArmorTotalDEF)

CritRate   = Math.min(0.65, 0.05 + (DEX * 0.008) + PassiveCritBonus) // Cap base: 65%
CritMult   = 1.50 + (DEX * 0.006) + PassiveCritMultBonus             // Base: 1.50x

Poise      = 40 + (VIT * 2.5) + ArmorPoise
MoveSpeed  = Math.min(310, 195 + (AGI * 2.2)) // pixels/segundo
```

```ts
// --- 2. DANO FÍSICO, ARMADURA & CRÍTICO ---
// Curva hiperbólica de defesa: DEF = 100 reduz 50% do dano; nunca anula 100% do dano.
ArmorMitigation(targetDEF) = 100 / (100 + Math.max(0, targetDEF))

// MotionValue: Leve 1 = 1.0, Leve 2 = 1.05, Leve 3 = 1.25, Pesado = 1.65, Sword Skill = 1.8..3.4
RawDamage = Attacker.ATK * MotionValue * (1 + SkillPowerBonus)

// Multiplicadores situacionais
IsCrit      = (Random01() < Attacker.CritRate)
CritFactor  = IsCrit ? Attacker.CritMult : 1.0
ExposeMult  = Target.isExposedAfterParry ? 2.20 : 1.0   // Janela de 1.8s após Parry Perfeito
StaggerMult = Target.isStaggered ? 1.35 : 1.0           // Alvo com postura quebrada
BlockMult   = Target.isBlocking ? 0.30 : 1.0            // Bloqueio reduz 70% do dano
GuardBkMult = Target.isGuardBroken ? 1.40 : 1.0         // Penalidade por zerar Stamina bloqueando

// Variação natural mínima (±4%) para manter combate previsível e justo
Variance   = 0.96 + (Random01() * 0.08)

FinalDamage = Math.max(
  1,
  Math.floor(
    RawDamage
    * ArmorMitigation(Target.DEF)
    * CritFactor
    * ExposeMult
    * StaggerMult
    * BlockMult
    * GuardBkMult
    * Variance
  )
)
```

```ts
// --- 3. QUEBRA DE POSTURA (POISE / STAGGER) ---
PoiseDamage = Attack.basePoiseDmg * (1 + (Attacker.STR * 0.015))
Target.currentPoise -= PoiseDamage

if (Target.currentPoise <= 0) {
  Target.isStaggered   = true
  Target.staggerTimer  = Target.isBoss ? 1.40 : 1.80 // segundos
  Target.currentPoise  = Target.maxPoise             // reseta após o stagger terminar
}
// Inimigos recuperam 15% da Poise/seg após 3.0s sem sofrer dano.
```

```ts
// --- 4. CUSTO & REGENERAÇÃO DE STAMINA ---
StaminaCost_LightAttack = 10
StaminaCost_HeavyAttack = 22
StaminaCost_Dodge       = 22
StaminaCost_BlockHit    = Math.max(8, (12 + (IncomingRawDamage * 0.45)) * (1 - RES * 0.008))
StaminaCost_Parry       = 0 // Parry Perfeito não consome Stamina

// Regeneração:
StaminaRegenDelay = 0.65 // segundos sem consumir Stamina
StaminaRegenRate  = 34 + (AGI * 0.9) // por segundo (metade se estiver segurando Bloqueio)
```

```ts
// --- 5. RECUPERAÇÃO DE SP (SKILL POINTS DE COMBATE) ---
SPRegenPassive     = 1.5 + (FOC * 0.15) // por segundo
SPGain_LightHit    = 6
SPGain_HeavyHit    = 12
SPGain_PerfectParry = 15
```

```ts
// --- 6. ESCALONAMENTO POR ANDAR (FLOOR 1..100) ---
FloorEnemyHP(baseHP, floor)   = Math.floor(baseHP  * Math.pow(1.14, floor - 1))
FloorEnemyATK(baseATK, floor) = Math.floor(baseATK * Math.pow(1.10, floor - 1))
FloorEnemyDEF(baseDEF, floor) = Math.floor(baseDEF + (floor - 1) * 4.5)
FloorEnemyCol(baseCol, floor) = Math.floor(baseCol * Math.pow(1.16, floor - 1))
FloorEnemyXP(baseXP, floor)   = Math.floor(baseXP  * Math.pow(1.15, floor - 1))
```

### 2.3 Tabela de Balanceamento — Andar 1 (Letalidade & TTK)

**Referência do Jogador Nv. 1** (Espada de Ferro do Novato `ATK 24`, Armadura de Couro `DEF 18`, `VIT/STR/DEX/AGI/FOC = 10`, `RES = 8`):
- `MaxHP = 312` | `MaxStamina = 140` | `MaxSP = 124` | `ATK = 43` | `DEF = 39` (mitigação ~28%)

| Entidade (Andar 1) | HP | ATK | DEF | Poise | Dano no Jogador (por golpe) | TTK no Jogador | Golpes p/ Matar (Leves) | Combo Letal (Parry + Skill) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **Batedor Kobold** (`kobold-scout`) | 165 | 108 | 18 | 45 | 78–86 | **4 golpes** | 5 golpes leves | 1 Parry + Contra-ataque + *Slash* = **Morte** |
| **Sentinela Kobold** (`kobold-sentinel`) | 220 | 122 | 34 | 80 | 88–98 | **3–4 golpes** | 6–7 golpes (ou Quebra de Guarda) | 1 Parry + *Vorpal Strike* = **Morte** |
| **Espreitador das Ruínas** (`ruin-stalker`) | 150 | 118 | 14 | 35 | 85–95 (+Sangramento) | **3 golpes** | 4–5 golpes leves | 1 Parry + Pesado + Leve = **Morte** |
| **Carrasco Kobold [Elite]** (`kobold-executioner`) | 520 | 155 | 42 | 140 | 112–135 (2 golpes pesados matam) | **2–3 golpes** | 15+ golpes leves | 2 Parries + 2 *Sword Skills* |
| **Varkul [Chefe — 3 Barras]** (`boss-cobalt-kobold-lord`) | 1800 (3×600) | 148–178 | 48 | 210 | 108–150 | **2–3 golpes** | Luta técnica (2.5–4 min) | Exige domínio de Parry, Esquiva e janelas de *Sword Skill* |

> **Princípio de Letalidade:** Em Aethelgard, enfrentar dois inimigos comuns sem posicionamento ou ignorar um telegraph vermelho resulta em morte em menos de 4 segundos. Em contrapartida, o jogador que lê telegraphs e executa *Parries Perfeitos* sente-se um espadachim letal capaz de encerrar duelos em segundos.

---

## 3. Regras Completas de Combate

### 3.1 Ataques Básicos

- **Ataque Leve (Combo de 3 Hits — Botão Esquerdo / `J`):**
  - **Hit 1 (Corte Diagonal):** 110ms startup, 80ms ativo, 150ms recovery. `MotionValue = 1.00`. Avanço curto (14px).
  - **Hit 2 (Corte Reverso):** 100ms startup, 80ms ativo, 160ms recovery. `MotionValue = 1.05`. Avanço curto (16px).
  - **Hit 3 (Estocada/Arco Finalizador):** 140ms startup, 90ms ativo, 240ms recovery. `MotionValue = 1.25`, `+25% PoiseDamage`.
  - *Cancelamento:* Esquiva e Bloqueio podem cancelar o recovery dos Hits 1 e 2 após 60ms.
- **Ataque Pesado (Quebra-Guarda — Botão Direito / `K` ou Segurar):**
  - Startup 260ms, ativo 100ms, recovery 310ms. `MotionValue = 1.65`, `PoiseDamage = 55`.
  - Quebra instantaneamente escudos levantados de inimigos comuns (como `kobold-sentinel`).
  - Pode ser carregado por até 450ms para `MotionValue = 2.15` e `PoiseDamage = 85`.

### 3.2 Sword Skills (Artes de Espada)

Inspiradas diretamente no sistema de assistência de *Aincrad*, as **Sword Skills** são técnicas pré-programadas de altíssimo impacto, equipadas em até **4 slots rápidos (`1`–`4` ou `Q/E/R/F`)**:

1. **Pré-Ativação (Telegraph do Jogador — 120–180ms):** A lâmina emite um flash geométrico e uma aura colorida envolve o avatar:
   - **Ciano (`#38BDF8`):** Skills de velocidade, investida linear e perfuração crítica.
   - **Dourada (`#FACC15`):** Skills de arco amplo, multi-hit equilibrado e controle de área.
   - **Carmesim (`#EF4444`):** Skills pesadas de impacto massivo, quebra de postura e fúria.
2. **Execução:** Movimento assistido de alta velocidade com rastro luminoso (*sword trail*), bônus de `Poise` durante o avanço (*Hyper Armor* parcial) e multiplicador de dano elevado (`1.8x` a `3.4x`).
3. **Post-Motion Lock (Vulnerabilidade Pós-Skill — 250ms a 450ms):** Assim que o último golpe conecta, o sistema impõe uma trava breve de pós-animação. Durante o *Post-Motion Lock*, o jogador **não pode esquivar nem bloquear** (a menos que possua a passiva de *Skill Connect* para encadear outra skill). Usar uma Sword Skill sem observar o padrão do inimigo é fatal.

### 3.3 Esquiva, Bloqueio & Parry Perfeito

| Mecânica | Input | Janela / Timing | Custo | Efeito Exato |
| :--- | :--- | :--- | :---: | :--- |
| **Esquiva (Dash)** | `Space` / `Shift` | **180ms i-frames** (20ms→200ms) em **320ms totais** | 22 Stamina | Move 115px na direção do input; atravessa projéteis e golpes; 150ms cooldown interno. |
| **Bloqueio (Guard)** | Segurar `RMB` / `L` | Ativo após 50ms enquanto segurar | `12 + 0.45 * Dano` por hit | Reduz **70% do dano físico** vindo do arco frontal de 150°. Zerar Stamina causa *Guard Break* (1.2s atordoado, +40% dano recebido). |
| **Parry Perfeito** | Pressionar `RMB` / `L` no impacto | **140ms** antes do hit conectar | **0 Stamina** | Faísca metálica + **hitstop 110ms** + som de aço agudo + restaura **+15 SP** + quebra postura de inimigos comuns (60% Poise em Elites/Chefes) + aplica **Exposto (2.2x dano por 1.8s)**. |

### 3.4 Telegraphing Justo e Legível

Nenhum inimigo ataca de forma instantânea ou injusta. Todo golpe perigoso exibe dois sinais simultâneos **450ms a 750ms antes do impacto**:
1. **Brilho no Inimigo:** Flash na arma/olhos com código de cor rigoroso:
   - **Âmbar (`#F59E0B`):** Ataque padrão — pode ser **Bloqueado**, **Aparado (Parry)** ou **Esquivado**.
   - **Carmesim (`#DC2626`):** Ataque Indefensável / Quebra-Guarda — **ignora Bloqueio**; exige **Esquiva** ou reposicionamento (alguns golpes carmesim específicos de chefes não podem ser aparados e exibem ícone de escudo rachado).
2. **Zona de Perigo no Chão:** Projeção translúcida (cone, retângulo de investida ou círculo de impacto) com contorno nítido e preenchimento interno que cresce até 100% no exato frame do golpe.

### 3.5 Chefes Multi-Fase (Estilo Aincrad)

- **Entrada Cinematográfica:** Ao cruzar a névoa da Câmara do Chefe, um banner holográfico desliza pela tela exibindo Nome, Título e Nível do Chefe, enquanto a trilha sonora transita para o tema de batalha.
- **Barras de HP Empilhadas:** O HUD superior exibe barras sobrepostas com indicador numérico (`x3`, `x2`, `x1`), mudando de cor conforme cada camada é destruída: **Verde (`#22C55E`) → Amarela (`#EAB308`) → Vermelha (`#EF4444`)**.
- **Transição de Fase:** Ao zerar uma barra, o chefe sofre um recuo breve, torna-se invulnerável por 1.2s, emite uma onda de choque que empurra o jogador sem causar dano, altera sua postura/arma e desbloqueia novos padrões.
- **Derrota & Last Attack Bonus:** Ao zerar a última barra, o tempo desacelera (hitstop dramático de 280ms) e o chefe se desfaz em dezenas de **fragmentos poligonais luminosos** acompanhados da notificação holográfica *CONGRATULATIONS — FLOOR BOSS DEFEATED* e entrega do item exclusivo **Last Attack Bonus**.

### 3.6 Modos de Morte (Seleção na Criação do Save)

| Modo | Descrição | Consequência ao atingir 0 HP | Recompensa / Distinção |
| :--- | :--- | :--- | :--- |
| **Modo Aincrad (Hardcore)** | Experiência autêntica da Torre da Morte. | **Permadeath.** O avatar se estilhaça; o slot de save é selado como `CAÍDO` e arquivado no *Memorial dos Sobreviventes* com histórico de andar, tempo e causa da morte. | Selo dourado *Beater/Survivor* no perfil, +10% taxa de drop raro. |
| **Modo Lethal Standard** | Alta letalidade com punição severa, sem apagar o save. | Retorno imediato à Praça da Fonte da Cidade Segura. Perde **35% do Col** e **35% dos consumíveis/materiais não-equipados** carregados. Toda a dungeon do andar é resetada (inimigos e armadilhas voltam; atalhos e chaves permanentes são mantidos). | Permite aprender padrões de chefes mantendo a tensão de risco/recompensa. |

---

## 4. Arquitetura da Árvore de Habilidades Gigante

### 4.1 Estrutura do Grafo (4 Ramos Interconectados — 48 Habilidades)

A árvore é apresentada em uma tela panorâmica navegável (zoom + pan) com fundo geométrico estilo circuito hexagonal de Aethelgard. O jogador começa com o núcleo **Despertar da Lâmina** desbloqueado automaticamente no Nv. 1 e pode expandir em quatro direções principais, com **nós de ponte (sinergias cruzadas)** que conectam ramos adjacentes — incluindo o nó secreto/avançado **Empunhadura Dupla (`weapon-dual-blades`)**.

```mermaid
flowchart TD
    CORE["Despertar da Lâmina (Início)"]
    CORE --> W1["Ramo 1: Maestria de Armas (12)"]
    CORE --> S1["Ramo 2: Artes de Combate / Sword Skills (12)"]
    CORE --> E1["Ramo 3: Sobrevivência & Exploração (12)"]
    CORE --> P1["Ramo 4: Passivas & Sinergias (12)"]

    W1 -. "Ponte: Espada 1M + Reflexo" .-> DUAL["SECRETO: Empunhadura Dupla (weapon-dual-blades)"]
    P1 -. "Ponte: Foco de Batalha" .-> DUAL
    DUAL --> STAR["Ultimate: Tempestade Estelar (skill-starburst-tempest)"]
    S1 -. "Ponte: Skill Connect" .-> P1
    E1 -. "Ponte: Análise Letal" .-> P1
```

### 4.2 Tabela Completa das 48 Habilidades

> **Legenda de Tipos:** `mastery` (libera uso/bônus estrutural de classe de arma ou sistema) | `active` (Sword Skill ou habilidade ativável em slot) | `passive` (efeito contínuo ou gatilho automático).

#### Ramo 1 — Maestria de Armas (12 Habilidades)

| `id` | Nome | Ramo | Tipo | Custo (Pts) | Pré-requisitos | SP / Cooldown | Efeito Numérico Exato |
| :--- | :--- | :--- | :--- | :---: | :--- | :---: | :--- |
| `weapon-sword-1h` | Maestria: Espada 1M | Maestria de Armas | `mastery` | 1 | — | — | +10% ATK com Espada 1M; -10% recovery no 3º hit do combo leve. |
| `weapon-rapier` | Maestria: Rapieira | Maestria de Armas | `mastery` | 1 | — | — | Libera Rapieiras; +12% CritRate e +15% velocidade de ataque com estocadas. |
| `weapon-greatsword-2h` | Maestria: Espada 2M | Maestria de Armas | `mastery` | 1 | — | — | Libera Espadas 2M; +30% PoiseDamage e +15% alcance de arco. |
| `weapon-spear` | Maestria: Lança | Maestria de Armas | `mastery` | 1 | `weapon-rapier` | — | Libera Lanças; +35px alcance frontal e +12% dano em inimigos a >60px. |
| `weapon-battleaxe` | Maestria: Machado de Guerra | Maestria de Armas | `mastery` | 1 | `weapon-greatsword-2h` | — | Libera Machados; ataques pesados causam +25% dano contra alvos com armadura (`DEF >= 30`). |
| `weapon-daggers` | Maestria: Adagas | Maestria de Armas | `mastery` | 1 | `weapon-rapier` | — | Libera Adagas; -25% custo de Stamina em ataques leves e +35% dano pelas costas (*Backstab*). |
| `weapon-shield` | Maestria: Escudo | Maestria de Armas | `mastery` | 1 | `weapon-sword-1h` | — | Libera Escudos; mitigação do Bloqueio sobe de 70% para 85% e +20ms na janela de Parry. |
| `weapon-blade-tempo` | Cadência da Lâmina | Maestria de Armas | `passive` | 2 | `weapon-sword-1h` | — | Acertar o 3º hit do combo leve concede +12% ATK por 4s (acumula até 2x). |
| `weapon-piercing-point` | Ponto de Ruptura | Maestria de Armas | `passive` | 2 | `weapon-rapier`, `weapon-spear` | — | Ataques perfurantes ignoram 20% da `DEF` do alvo. |
| `weapon-iron-cleave` | Fio Esmagador | Maestria de Armas | `passive` | 2 | `weapon-greatsword-2h`, `weapon-battleaxe` | — | Ataques pesados carregados aplicam +40% PoiseDamage e *Hyper Armor* de 250ms. |
| `weapon-bulwark-bash` | Golpe de Broquel | Maestria de Armas | `active` | 2 | `weapon-shield` | 18 SP / 7s | Investida curta com escudo (65px) causando 1.3x ATK e 75 PoiseDamage; cancela telegraphs âmbar. |
| `weapon-dual-blades` | **Empunhadura Dupla** *(Secreta)* | Maestria de Armas | `mastery` | 4 | `weapon-blade-tempo`, `passive-parry-surge`, `AGI >= 20` | — | Permite equipar 2 Espadas 1M simultaneamente (2ª arma contribui com 55% do ATK); combo leve vira 5 hits ultrarrápidos; desativa Escudo. |

#### Ramo 2 — Artes de Combate / Sword Skills (12 Habilidades)

| `id` | Nome | Ramo | Tipo | Custo (Pts) | Pré-requisitos | SP / Cooldown | Efeito Numérico Exato |
| :--- | :--- | :--- | :--- | :---: | :--- | :---: | :--- |
| `skill-slant` | Corte Oblíquo (*Slant*) | Artes de Combate | `active` | 1 | — | 16 SP / 4s | Aura Ciano. Corte diagonal veloz (1.85x ATK, 35 PoiseDmg). Recovery: 260ms. |
| `skill-horizontal-square` | Quadrado Horizontal | Artes de Combate | `active` | 2 | `skill-slant` | 28 SP / 8s | Aura Dourada. Combo de 4 cortes em losango (4×0.72x ATK = 2.88x total). Recovery: 340ms. |
| `skill-sonic-leap` | Salto Sônico (*Sonic Leap*) | Artes de Combate | `active` | 2 | `skill-slant` | 26 SP / 7s | Aura Ciano. Salto de 160px seguido de corte descendente (2.35x ATK, 60 PoiseDmg). Recovery: 320ms. |
| `skill-vorpal-strike` | Estocada Vorpal (*Vorpal Strike*) | Artes de Combate | `active` | 2 | `skill-sonic-leap` | 32 SP / 9s | Aura Carmesim. Estocada linear de 190px (2.90x ATK, 85 PoiseDmg, ignora 30% DEF). Recovery: 420ms. |
| `skill-linear-thrust` | Estocada Linear (*Linear*) | Artes de Combate | `active` | 1 | `weapon-rapier` | 15 SP / 3.5s | Aura Ciano. Estocada instantânea de 120px (1.75x ATK, +25% CritRate). Recovery: 250ms. |
| `skill-star-splash` | Rajada Estelar (*Star Splash*) | Artes de Combate | `active` | 3 | `skill-linear-thrust` | 34 SP / 10s | Aura Ciano. 6 estocadas ultrarrápidas em cone curto (6×0.55x ATK = 3.30x total). Recovery: 390ms. |
| `skill-avalanche` | Avalanche de Ferro | Artes de Combate | `active` | 2 | `weapon-greatsword-2h` | 30 SP / 9s | Aura Carmesim. Golpe vertical que cria fissura frontal de 110px (2.60x ATK, 110 PoiseDmg, quebra guarda). Recovery: 440ms. |
| `skill-whirlwind-arc` | Arco Ciclone | Artes de Combate | `active` | 2 | `skill-horizontal-square` | 26 SP / 7.5s | Aura Dourada. Giro 360° em raio de 95px (2.10x ATK em todos os inimigos próximos, empurrão leve). Recovery: 330ms. |
| `skill-phantom-step` | Corte Fantasma | Artes de Combate | `active` | 2 | `weapon-daggers` | 24 SP / 8s | Aura Ciano. Teleporta 110px atrás do alvo mais próximo e desfere corte duplo (2×1.10x ATK, garante Backstab). Recovery: 270ms. |
| `skill-piercing-lance` | Lança Perfurante | Artes de Combate | `active` | 2 | `weapon-spear` | 28 SP / 8s | Aura Dourada. Investida perfurante que atravessa até 3 inimigos em linha de 180px (2.40x ATK). Recovery: 360ms. |
| `skill-crimson-cleaver` | Fendedor Carmesim | Artes de Combate | `active` | 3 | `skill-avalanche`, `weapon-battleaxe` | 36 SP / 11s | Aura Carmesim. Corte brutal em arco 180° (3.10x ATK, +40% dano se o alvo estiver Staggered). Recovery: 450ms. |
| `skill-starburst-tempest` | **Tempestade Estelar** *(Ultimate)* | Artes de Combate | `active` | 4 | `weapon-dual-blades`, `skill-vorpal-strike` | 65 SP / 22s | Aura Ciano/Dourada. Sequência icônica de 12 golpes encadeados em alta velocidade (total 5.40x ATK, Hyper Armor parcial). Recovery: 450ms. |

#### Ramo 3 — Sobrevivência & Exploração (12 Habilidades)

| `id` | Nome | Ramo | Tipo | Custo (Pts) | Pré-requisitos | SP / Cooldown | Efeito Numérico Exato |
| :--- | :--- | :--- | :--- | :---: | :--- | :---: | :--- |
| `surv-trap-sense` | Sentido de Armadilhas | Sobrevivência | `passive` | 1 | — | — | Destaca placas de pressão, espinhos e paredes secretas com contorno âmbar a até 180px. |
| `surv-enemy-scan` | Análise de Batalha | Sobrevivência | `active` | 1 | — | 10 SP / 12s | Revela HP exato, Poise restante, fraquezas e próximo ataque de inimigos na tela por 20s. |
| `surv-quiet-step` | Passos Silenciosos | Sobrevivência | `passive` | 1 | — | — | Reduz raio de detecção (aggro) dos inimigos em 35%; primeiro golpe fora de combate causa +30% dano. |
| `surv-crystal-affinity` | Afinidade Cristalina | Sobrevivência | `passive` | 1 | — | — | Cristais de Cura restauram +25% HP adicional; cooldown de cristais reduzido em 20%. |
| `surv-alchemy-basics` | Alquimia de Campo | Sobrevivência | `mastery` | 2 | `surv-crystal-affinity` | — | Permite sintetizar Cristais de Cura e Antídoto na Cidade Segura usando ingredientes de dungeon com 30% de desconto. |
| `surv-forging-basics` | Forja de Ferroluz | Sobrevivência | `mastery` | 2 | — | — | Libera refino de armas/armaduras até +5 na bigorna da Cidade Segura (+8% atributo por nível). |
| `surv-master-smith` | Mestre Forjador | Sobrevivência | `mastery` | 3 | `surv-forging-basics` | — | Libera refino até +10 e garante +15% de chance de criar afixo bônus ao forjar equipamentos raros. |
| `surv-ambush-evasion` | Instinto de Emboscada | Sobrevivência | `passive` | 2 | `surv-trap-sense` | — | Reduz em 50% o dano de armadilhas e concede 0.8s de velocidade (+35% MoveSpeed) ao ativar uma sala selada. |
| `surv-treasure-hunter` | Olho de Coletor | Sobrevivência | `passive` | 2 | `surv-trap-sense`, `surv-enemy-scan` | — | +20% Col obtido de inimigos e +15% chance de drop de itens Incomuns/Raros. |
| `surv-field-triage` | Triagem de Emergência | Sobrevivência | `active` | 2 | `surv-alchemy-basics` | 25 SP / 25s | Canaliza 0.8s para remover Sangramento/Veneno e regenerar 20% do MaxHP ao longo de 6s. |
| `surv-shadow-cloak` | Manto de Sombras | Sobrevivência | `active` | 3 | `surv-quiet-step` | 28 SP / 18s | Fica semi-invisível por 4.5s (+20% MoveSpeed). Atacar quebra o efeito garantindo Crítico. |
| `surv-weakpoint-eye` | Olho de Ponto Fraco | Sobrevivência | `passive` | 3 | `surv-enemy-scan`, `surv-treasure-hunter` | — | Inimigos escaneados sofrem +15% de dano Crítico e +20% de PoiseDamage. |

#### Ramo 4 — Passivas & Sinergias Avançadas (12 Habilidades)

| `id` | Nome | Ramo | Tipo | Custo (Pts) | Pré-requisitos | SP / Cooldown | Efeito Numérico Exato |
| :--- | :--- | :--- | :--- | :---: | :--- | :---: | :--- |
| `passive-parry-surge` | Fluxo de Parry | Passivas & Sinergias | `passive` | 1 | — | — | Parry Perfeito restaura **+35 Stamina** e **+10 SP** extras (total +25 SP). |
| `passive-bleed-edge` | Lâmina Serrilhada | Passivas & Sinergias | `passive` | 1 | — | — | Acertos Críticos e Sword Skills aplicam 1 acúmulo de **Sangramento** (8% ATK/s por 5s, acumula até 5x). |
| `passive-crimson-resolve` | Fúria da Linha de Frente | Passivas & Sinergias | `passive` | 2 | — | — | Abaixo de 35% HP, ganha +22% ATK, +15% CritRate e +12% MoveSpeed. |
| `passive-outnumbered` | Postura de Cerco | Passivas & Sinergias | `passive` | 2 | — | — | Quando há 2+ inimigos a menos de 140px, ganha +18% DEF e +15% dano em ataques de área. |
| `passive-riposte-mastery` | Contra-Ataque Letal | Passivas & Sinergias | `passive` | 2 | `passive-parry-surge` | — | Multiplicador do estado *Exposto* pós-Parry sobe de `2.2x` para `2.6x` e dura +0.4s (total 2.2s). |
| `passive-hemorrhage` | Hemorragia Crítica | Passivas & Sinergias | `passive` | 2 | `passive-bleed-edge` | — | Ao atingir 5 acúmulos de Sangramento, causa explosão instantânea de **1.8x ATK** ignorando armadura e consome os acúmulos. |
| `passive-skill-connect` | **Skill Connect** | Passivas & Sinergias | `passive` | 3 | `skill-horizontal-square`, `passive-parry-surge` | — | Permite cancelar os últimos 180ms do *Post-Motion Lock* de uma Sword Skill ativando outra Sword Skill diferente (+15% dano na 2ª skill). |
| `passive-evasive-focus` | Reflexo de Esquiva | Passivas & Sinergias | `passive` | 2 | — | — | Esquivar perfeitamente (i-frame atravessando golpe inimigo) restaura 12 SP e concede +20% ATK no próximo ataque em 2s. |
| `passive-iron-will` | Vontade de Sobreviver | Passivas & Sinergias | `passive` | 3 | `passive-crimson-resolve` | — | Uma vez por incursão na dungeon, ao receber dano fatal, sobrevive com **1 HP** e 1.0s de invulnerabilidade (ativa alerta visual de cristal trincado). |
| `passive-poise-breaker` | Quebrador de Postura | Passivas & Sinergias | `passive` | 2 | `passive-outnumbered` | — | Causar Stagger em um inimigo restaura 25 Stamina e reduz os cooldowns de Sword Skills em 1.5s. |
| `passive-battle-trance` | Transe de Batalha | Passivas & Sinergias | `passive` | 3 | `passive-evasive-focus`, `passive-riposte-mastery` | — | Cada 3 ataques consecutivos sem sofrer dano concedem +6% velocidade de ataque e +6% CritMult (máx. 4 acúmulos; reseta ao levar dano). |
| `passive-last-attacker` | Espírito do Last Attack | Passivas & Sinergias | `passive` | 3 | `passive-poise-breaker`, `passive-hemorrhage` | — | Causa +25% de dano contra inimigos ou barras de Chefe abaixo de 25% HP. |

---

## 5. Design Detalhado do Andar 1 — Pradaria de Pedra & Catacumbas de Valbanna

### 5.1 Identidade Visual & Paleta Anime

O Andar 1 contrasta a claridade nostálgica de uma vila medieval suspensa sob o céu azul de Aethelgard com a claustrofobia fria das catacumbas antigas esculpidas sob a muralha.

- **Cidade Segura (Vila de Valbanna):** Pedras claras ensolaradas (`#D6D3C9`), telhados azul-ardósia (`#3B526B`), água cristalina da fonte (`#38BDF8`), grama esmeralda vibrante (`#4ADE80`) e luz dourada de fim de tarde (`#FDE68A`).
- **Catacumbas / Dungeon:** Pedra antiga azul-acinzentada (`#334155`), sombras indigo profundas (`#0F172A`), tochas de chama âmbar (`#F59E0B`), musgo úmido (`#15803D`) e marcas de lâmina enferrujada (`#7C2D12`).
- **Sinalização de Combate & UI:** HUD translúcido branco-gelo (`#F8FAFC` / `rgba(15,23,42,0.78)`), destaque ciano MMO (`#22D3EE`), telegraph bloqueável âmbar (`#F59E0B`), telegraph indefensável carmesim (`#EF4444`).

### 5.2 Mapa Conceitual & Fluxo de Exploração

```text
                           [ SALA SECRETA 2: Santuário da Lâmina ]
                                           ▲ (Parede Ilusória)
                                           │
[ CIDADE SEGURA: VILA DE VALBANNA ]        │
  (Praça da Fonte | Ferreiro | Mercador    │
   Quadro de Rumores | Portal do Andar)    │
         │                                 │
         │ (Portão Norte)                  │
         ▼                                 │
[ ZONA 1: Corredores da Muralha Exterior ] ◄════ (ATALHO 1: Portão de Ferro) ════╗
         │                                                                       ║
         ▼                                                                       ║
[ ZONA 2: Galeria das Emboscadas ] ──► [ SALA SECRETA 1: Câmara do Baú Selado ]  ║
         │                              (Parede Rachada — destruir c/ Pesado)    ║
         ▼                                                                       ║
[ ZONA 3: Cripta das Lâminas Enferrujadas ] ═════════════════════════════════════╝
         │
         ▼
[ ZONA 4: Antecâmara do Trono ] ◄═══ (ATALHO 2: Elevador de Pedra p/ Vila)
         │
         ▼ (Portão Duplo de Cobalto — Zona Anti-Cristal)
[ CÂMARA DO CHEFE: Trono de Varkul, o Senhor Kobold de Cobalto ]
```

#### Descrição das Áreas
1. **Cidade Segura — Vila de Valbanna (`zone-valbanna-town`):** Zona pacífica com **Praça da Fonte** (recupera HP/SP ao máximo e salva o progresso), **Forja de Garrick**, **Banca de Cristais de Sera**, **Quadro de Rumores** (exibe contratos e dicas de exploração) e o **Portal do Andar** (inativo até o Chefe cair).
2. **Zona 1 — Corredores da Muralha Exterior (`zone-outer-wall`):** Introdução ao combate 1v1 contra Batedores Kobold, primeiro encontro com armadilha de espinhos visível e Diário #1.
3. **Zona 2 — Galeria das Emboscadas (`zone-ambush-gallery`):** Corredores estreitos com placas de dardos, uma **Sala de Emboscada de Portão Selado** (2 Batedores + 1 Sentinela) e uma parede rachada que leva à **Sala Secreta 1** (contém *Espada Longa Temperada* + 2 Cristais de Cura).
4. **Zona 3 — Cripta das Lâminas Enferrujadas (`zone-rusted-crypt`):** Salões amplos com pilares, patrulhas de Sentinelas e Espreitadores das Ruínas, **Atalho 1** (alavanca destranca portão de ferro direto para a Zona 1) e **Sala Secreta 2** (passagem oculta atrás de estandarte rasgado contendo *Anel do Fio Sanguíneo*).
5. **Zona 4 — Antecâmara do Trono (`zone-throne-antechamber`):** Guardada pelo Elite **Carrasco Kobold de Ferro** (`kobold-executioner`). Após derrotá-lo, o jogador ativa o **Atalho 2** (Elevador de Pedra que liga diretamente à entrada da Vila, evitando refazer o labirinto inteiro antes das tentativas contra o Chefe) e encontra um pequeno santuário de preparação antes do Portão de Cobalto.

### 5.3 Inimigos do Andar 1 (3 Comuns + 1 Elite)

| `id` | Nome | Tipo | HP / ATK / DEF / Poise | Comportamento de IA & Ataques Telegrafados | Drops |
| :--- | :--- | :---: | :---: | :--- | :--- |
| `kobold-scout` | Batedor Kobold | Comum | 165 / 108 / 18 / 45 | Agressivo e ágil; circula o jogador antes de investir. **Corte Rápido (Âmbar, 480ms, cone 70px)**; **Salto Rasante (Âmbar, 620ms, linha 120px)**. | 18–26 Col, *Presa de Kobold*, 12% Cristal de Cura. |
| `kobold-sentinel` | Sentinela Kobold | Comum | 220 / 122 / 34 / 80 | Mantém escudo levantado (reduz 60% dano de ataques leves frontais — exige Ataque Pesado, Parry ou flanqueio). **Estocada de Lança (Âmbar, 540ms, linha 105px)**; **Empurrão de Escudo (Carmesim, 650ms, cone 60px)**. | 25–35 Col, *Placa de Ferro*, 10% Escudo Redondo. |
| `ruin-stalker` | Espreitador das Ruínas | Comum | 150 / 118 / 14 / 35 | Fica agachado em sombras; ataca com saltos rápidos e aplica Sangramento. **Garra Dupla (Âmbar, 450ms, 2 hits)**; **Bote Predatório (Carmesim, 600ms, linha 145px)**. | 22–30 Col, *Garra Sombria*, 15% Cristal de Antídoto. |
| `kobold-executioner` | Carrasco Kobold de Ferro | **Elite** | 520 / 155 / 42 / 140 | Guardião pesado com machado gigante. Não recua a golpes leves. **Corte Vertical Esmagador (Carmesim, 720ms, retângulo 130×55px)**; **Giro Brutal (Âmbar, 640ms, círculo 100px)**; **Investida Furiosa (Âmbar, 580ms)**. | 120 Col, *Chave do Elevador*, 100% *Machado de Ferro Raro* ou *Amuleto de Vigor*. |

### 5.4 Armadilhas do Andar 1

- **Espinhos Retráteis (`trap-floor-spikes`):** Grade de ferro no chão. Ao pisar, emite clique metálico + brilho âmbar por **450ms** antes de disparar (causa 75 de dano + Sangramento leve). Pode ser atravessada com Esquiva.
- **Placa de Pressão com Dardos (`trap-dart-plate`):** Laje levemente elevada (destacada por `surv-trap-sense`). Dispara 3 dardos em sequência da parede lateral após **500ms** (45 de dano cada + Veneno). Os dardos também atingem inimigos!
- **Emboscada de Portão Selado (`trap-sealed-gate`):** Sala na Zona 2 cujas grades fecham com selo carmesim ao alcançar o centro, bloqueando Cristal de Teleporte até todos os 3 inimigos serem derrotados. Recompensa: Baú garantido com 90 Col e 1 Cristal de Cura.

### 5.5 Itens, Equipamentos & Consumíveis

| `id` | Nome | Categoria | Raridade | Preço (Col) | Efeito / Estatísticas |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `item-healing-crystal` | Cristal de Cura | Consumível | `common` | 60 | Restaura **160 HP** instantaneamente (cooldown 6s). |
| `item-antidote-crystal` | Cristal de Antídoto | Consumível | `common` | 45 | Remove Sangramento/Veneno e concede imunidade por 8s (cooldown 8s). |
| `item-teleport-crystal` | Cristal de Teleporte | Consumível | `uncommon` | 150 | Canaliza 1.5s e retorna à Vila de Valbanna. Inativo em Chefes/Emboscadas. |
| `item-stamina-draught` | Elixir de Vigor | Consumível | `common` | 50 | +40% regeneração de Stamina por 20s. |
| `equip-novice-iron-sword` | Espada de Ferro do Novato | Espada 1M | `common` | Inicial | `ATK 24` (`0.7 STR / 0.3 DEX`). |
| `equip-tempered-longsword` | Espada Longa Temperada | Espada 1M | `uncommon` | 240 / Sala Secreta 1 | `ATK 34`, `+6% CritRate`. |
| `equip-valbanna-rapier` | Rapieira de Valbanna | Rapieira | `uncommon` | 260 | `ATK 29`, `+12% CritRate`, `+10% Vel. Ataque`. |
| `equip-cobalt-greatsword` | Montante de Cobalto | Espada 2M | `rare` | 420 / Forja | `ATK 48`, `+25 PoiseDamage`, `-8% MoveSpeed`. |
| `equip-leather-tunic` | Túnica de Couro Reforçado | Armadura | `common` | Inicial | `DEF 18`, `Poise +10`. |
| `equip-vanguard-brigandine` | Brigantina da Vanguard | Armadura | `uncommon` | 280 | `DEF 32`, `MaxHP +40`, `Poise +22`. |
| `equip-blood-edge-ring` | Anel do Fio Sanguíneo | Acessório | `rare` | Sala Secreta 2 | `+8% CritMult`, ataques críticos curam 10 HP. |
| `equip-coat-of-midnight` | **Sobretudo da Meia-Noite** | Armadura | `relic` | **Last Attack Bonus** | `DEF 42`, `MaxHP +55`, `AGI +4`, `+10% janela de Esquiva`, silhueta negra icônica. |

### 5.6 NPCs da Vila de Valbanna (Diálogos)

1. **Garrick, o Ferreiro de Ferroluz (`npc-blacksmith`):**
   - *Saudação:* `"Se a sua lâmina quebrar no meio de uma emboscada, não é só o aço que morre aqui dentro. Traga minério e Col — eu garanto que seu fio corte até a carapaça de um Kobold."`
   - *Serviço:* Compra/venda de armas, Refino (+1 a +5 com `surv-forging-basics`).
2. **Sera, Mercadora de Cristais (`npc-crystal-merchant`):**
   - *Saudação:* `"Um Cristal de Teleporte custa 150 Col. Sua vida não tem preço de reposição. Nunca cruze a Muralha Exterior sem pelo menos dois de Cura no cinto."`
   - *Serviço:* Venda de Cristais e Elixires; compra de drops de monstros.
3. **Kaelen, Batedor da Vanguard (`npc-vanguard-scout`):**
   - *Saudação:* `"Ouvimos boatos sobre o Chefe no fundo das catacumbas. Dizem que ele luta com machado e escudo, mas cuidado... quando a primeira barra de vida quebra, o padrão dele muda completamente. Fique de olho no brilho carmesim."`
   - *Serviço:* Entrega pistas sobre o Atalho 2 e atualiza o Quadro de Rumores.

### 5.7 Diários de Exploradores Caídos (Lore Ambiental)

1. **Diário #1 — Entrada da Muralha (`lore-diary-01`):** *"Dia 4. A praça ainda está em pânico, mas quem fica parado morre de medo ou sem Col. Descobri que os Kobolds sempre levantam o ombro direito antes de investir. Se você aparar no instante certo, o som do aço parece congelar o tempo."*
2. **Diário #2 — Galeria das Emboscadas (`lore-diary-02`):** *"Dia 9. O portão fechou atrás do meu grupo e nossos Cristais de Teleporte ficaram cinzentos. Não funcionam em salas seladas! Um de nós notou uma rachadura na parede leste... espero que quem ler isso encontre o que deixamos lá."*
3. **Diário #3 — Cripta Enferrujada (`lore-diary-03`):** *"Dia 14. Os Espreitadores não dão chance para quem gasta toda a Stamina esquivando sem pensar. Guarde fôlego para bloquear ou aparar. Encontrei a alavanca que abre o portão de volta à muralha — finalmente uma rota segura."*
4. **Diário #4 — Antecâmara do Trono (`lore-diary-04`):** *"Dia 19. Vimos o Senhor Kobold de Cobalto. Três barras de HP empilhadas. Derrubamos a primeira achando que a luta estava ganha... então ele jogou o escudo fora e puxou uma lâmina curva que rasgou nossa formação inteira. Não tente bloquear o brilho carmesim."*

### 5.8 Chefe do Andar 1 — Varkul, o Senhor Kobold de Cobalto

- **ID:** `boss-cobalt-kobold-lord`
- **HP Total:** `1800 HP` divididos em **3 barras empilhadas de 600 HP cada** (`Verde → Amarela → Vermelha`).
- **Atributos Base:** `ATK 148` (sobe para `162` na Fase 2 e `178` na Fase 3) | `DEF 48` | `Poise 210`.
- **Regras da Arena:** Salão circular amplo com 4 pilares destrutíveis; **Zona Anti-Cristal de Teleporte**.

#### Fases & Padrões de Ataque

1. **Fase 1 — Barra Verde (1800 → 1201 HP): *Machado de Cobalto & Escudo Pesado***
   - Ritmo metódico; testa fundamentos de Parry e Ataque Pesado.
   - **Combo de Machado (Âmbar, 550ms + 480ms):** Dois cortes horizontais amplos (cone 120px). Ambos aparaveis.
   - **Investida de Escudo (Carmesim, 680ms):** Linha reta de 200px; derruba pilares se colidir (causa 1.5s de atordoamento no chefe se bater em pilar!).
   - **Golpe Sísmico (Âmbar, 640ms):** Impacto circular de 110px ao redor de Varkul.
2. **Fase 2 — Barra Amarela (1200 → 601 HP): *Lâmina Curva de Cobalto (Nodachi)***
   - *Transição:* Varkul estilhaça o próprio escudo em uma onda de choque (empurra sem dano) e desembainha uma longa lâmina curva azul-cobalto. Velocidade de movimento +20%.
   - **Corte Crescente (Âmbar, 480ms):** Arco rápido de 150px com passo à frente.
   - **Onda de Choque de Cobalto (Carmesim, 650ms):** Dispara 3 feixes cortantes em leque no chão (alcance 280px). Exige esquiva lateral ou atravessar com i-frames.
   - **Dança das Três Lâminas (Âmbar → Âmbar → Carmesim):** Sequência rápida de 3 cortes; aparar o 1º ou 2º interrompe o 3º golpe carmesim.
3. **Fase 3 — Barra Vermelha (600 → 0 HP): *Fúria Carmesim***
   - *Transição:* Aura carmesim permanente envolve Varkul; ele ruge invocando **2 Sentinelas Kobold** (ocorre apenas uma vez na luta) para pressionar o posicionamento do jogador.
   - **Salto Cataclísmico (Carmesim, 740ms):** Salta para fora da tela por 0.3s e projeta um círculo vermelho de 145px onde aterrissa com explosão de impacto.
   - **Tempestade de Cobalto (Âmbar, 560ms):** Giro duplo de 360° com deslocamento, seguido de pausa vulnerável de 1.1s (janela ideal para Sword Skill).

#### Recompensas da Vitória
- **Recompensa Padrão:** `600 Col`, `450 XP`, **Chave de Ascensão do Andar 1** (ativa o Portal para o Andar 2 na Vila de Valbanna) e 2 Cristais de Cura.
- **Last Attack Bonus:** `equip-coat-of-midnight` (*Sobretudo da Meia-Noite* — Relíquia exclusiva).

---

## 6. Manifesto de Assets (`ASSET_MANIFEST`)

Todos os assets listados abaixo devem ser criados no repositório `MateusKrelling/criador-assets-jogos` seguindo estritamente o caminho:

```text
assets-src/anime-dungeoncrawler/<subcategoria>/<id>.asset.js
```

Subcategorias permitidas: `personagens`, `inimigos`, `chefes`, `cenario`, `ui`, `itens`, `vfx`.  
Todos os `<id>` seguem rigorosamente `^[a-z0-9]+(?:-[a-z0-9]+)*$`.

### 6.1 Fase 0 — Core Jogável / Vertical Slice Inicial (10 Assets)

| `id` | `subcategoria` | `fase` | `tipo` | `dimensoes` | `animated` | `frames` | `fps` | `descricao` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `hero-swordsman-idle` | `personagens` | Fase 0 | `2d` | `64x64` | `true` | 8 | 10 | Espadachim anime de capa escura e espada 1M em postura de combate respirando (vista top-down 3/4). |
| `hero-swordsman-run` | `personagens` | Fase 0 | `2d` | `64x64` | `true` | 8 | 14 | Corrida ágil do espadachim com capa esvoaçante e lâmina inclinada para trás. |
| `hero-swordsman-attack` | `personagens` | Fase 0 | `2d` | `96x96` | `true` | 6 | 16 | Sequência de corte diagonal de espada com arco de movimento limpo estilo anime. |
| `hero-swordsman-dodge` | `personagens` | Fase 0 | `2d` | `64x64` | `true` | 5 | 18 | Dash evasivo baixo com silhueta alongada e rastro azul-gelo de i-frames. |
| `hero-swordsman-parry` | `personagens` | Fase 0 | `2d` | `64x64` | `true` | 4 | 14 | Postura defensiva de bloqueio com lâmina cruzada e brilho metálico de parry. |
| `kobold-scout` | `inimigos` | Fase 0 | `2d` | `64x64` | `true` | 6 | 10 | Batedor Kobold com machadinha e armadura de couro desgastada em idle/movimento. |
| `tile-dungeon-stone` | `cenario` | Fase 0 | `2d` | `128x128` | `false` | 1 | 0 | Atlas modular 2×2 de piso de pedra antiga azulada das catacumbas com rachaduras e musgo. |
| `hud-health-frame` | `ui` | Fase 0 | `svg` | `320x64` | `false` | 1 | 0 | Moldura holográfica translúcida estilo SAO para barras de HP, Stamina e SP do jogador. |
| `vfx-sword-slash-cyan` | `vfx` | Fase 0 | `2d` | `96x96` | `true` | 5 | 20 | Arco luminoso ciano de corte de espada / Sword Skill com partículas geométricas. |
| `vfx-parry-spark` | `vfx` | Fase 0 | `2d` | `96x96` | `true` | 6 | 24 | Explosão estrelada dourado-branca de faísca metálica para feedback de Parry Perfeito. |

### 6.2 Fase 1 — Combate Completo & Exploração do Andar 1 (24 Assets)

| `id` | `subcategoria` | `fase` | `tipo` | `dimensoes` | `animated` | `frames` | `fps` | `descricao` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `hero-swordsman-skill` | `personagens` | Fase 1 | `2d` | `96x96` | `true` | 8 | 18 | Animação dramática de ativação e investida de Sword Skill com aura luminosa. |
| `hero-swordsman-hurt` | `personagens` | Fase 1 | `2d` | `64x64` | `true` | 4 | 14 | Recuo de impacto e flash de dano no avatar do jogador. |
| `npc-blacksmith` | `personagens` | Fase 1 | `2d` | `64x64` | `true` | 6 | 8 | Garrick, o Ferreiro de Ferroluz, batendo martelo suavemente perto da bigorna. |
| `npc-crystal-merchant` | `personagens` | Fase 1 | `2d` | `64x64` | `true` | 6 | 8 | Sera, Mercadora de Cristais com capa azul e bolsa cintilante de cristais. |
| `npc-vanguard-scout` | `personagens` | Fase 1 | `2d` | `64x64` | `true` | 6 | 8 | Kaelen, Batedor da Vanguard de armadura leve observando mapa holográfico. |
| `kobold-sentinel` | `inimigos` | Fase 1 | `2d` | `64x64` | `true` | 6 | 10 | Sentinela Kobold com escudo redondo de ferro e lança curta. |
| `ruin-stalker` | `inimigos` | Fase 1 | `2d` | `64x64` | `true` | 6 | 12 | Besta sombria ágil das catacumbas com olhos âmbar e garras afiadas. |
| `kobold-executioner` | `inimigos` | Fase 1 | `2d` | `96x96` | `true` | 6 | 10 | Elite Carrasco Kobold de Ferro com ombreiras pesadas e machado de duas mãos. |
| `tile-valbanna-town` | `cenario` | Fase 1 | `2d` | `128x128` | `false` | 1 | 0 | Atlas modular de paralelepípedos ensolarados e bordas de grama da Vila de Valbanna. |
| `tile-dungeon-wall` | `cenario` | Fase 1 | `2d` | `128x128` | `false` | 1 | 0 | Paredes espessas de pedra antiga com relevo 3/4, rachaduras e suporte de tocha. |
| `prop-town-fountain` | `cenario` | Fase 1 | `2d` | `128x128` | `true` | 6 | 10 | Fonte cristalina central da Praça de Valbanna com água cintilante em loop. |
| `prop-wall-torch` | `cenario` | Fase 1 | `2d` | `32x48` | `true` | 6 | 12 | Tocha de parede com chama anime vibrante e halo âmbar. |
| `prop-floor-spikes` | `cenario` | Fase 1 | `2d` | `64x64` | `true` | 4 | 16 | Armadilha de espinhos retráteis (recolhida, aviso âmbar, disparada). |
| `prop-iron-gate` | `cenario` | Fase 1 | `2d` | `96x96` | `true` | 4 | 10 | Portão de ferro de atalho/emboscada com selo luminoso e animação de abertura. |
| `prop-treasure-chest` | `cenario` | Fase 1 | `2d` | `48x48` | `true` | 4 | 10 | Baú ornamentado medieval-futurista com brilho ciano ao abrir. |
| `prop-cracked-wall` | `cenario` | Fase 1 | `2d` | `64x64` | `false` | 1 | 0 | Parede rachada destrutível que oculta a Sala Secreta 1. |
| `item-healing-crystal` | `itens` | Fase 1 | `svg` | `48x48` | `false` | 1 | 0 | Cristal prismático verde-esmeralda translúcido com brilho interno. |
| `item-antidote-crystal` | `itens` | Fase 1 | `svg` | `48x48` | `false` | 1 | 0 | Cristal prismático violeta-ciano purificador de status negativos. |
| `item-teleport-crystal` | `itens` | Fase 1 | `svg` | `48x48` | `false` | 1 | 0 | Cristal azul-celeste hexagonal com anel rúnico de teleporte. |
| `item-col-coin` | `itens` | Fase 1 | `2d` | `32x32` | `true` | 6 | 12 | Moeda hexagonal *Col* girando com reflexo metálico azul-prateado. |
| `vfx-telegraph-amber` | `vfx` | Fase 1 | `svg` | `128x128` | `false` | 1 | 0 | Marcador geométrico âmbar de zona de perigo bloqueável/aparável. |
| `vfx-telegraph-crimson` | `vfx` | Fase 1 | `svg` | `128x128` | `false` | 1 | 0 | Marcador geométrico carmesim de ataque indefensável com borda pulsante. |
| `vfx-blood-bleed` | `vfx` | Fase 1 | `2d` | `64x64` | `true` | 5 | 16 | Partículas estilizadas carmesim de acerto crítico e acúmulo de Sangramento. |
| `ui-minimap-frame` | `ui` | Fase 1 | `svg` | `192x192` | `false` | 1 | 0 | Moldura circular/octogonal translúcida estilo MMO para o minimapa do andar. |

### 6.3 Fase 2 — Chefe do Andar 1 & Polimento Cinematográfico (10 Assets)

| `id` | `subcategoria` | `fase` | `tipo` | `dimensoes` | `animated` | `frames` | `fps` | `descricao` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `boss-cobalt-kobold-lord` | `chefes` | Fase 2 | `2d` | `128x128` | `true` | 8 | 10 | Varkul, Senhor Kobold de Cobalto (Fase 1: Machado de Cobalto + Escudo Pesado). |
| `boss-cobalt-kobold-phase2` | `chefes` | Fase 2 | `2d` | `128x128` | `true` | 8 | 12 | Varkul sem escudo empunhando a Lâmina Curva de Cobalto (Nodachi) com aura azul. |
| `boss-cobalt-kobold-phase3` | `chefes` | Fase 2 | `2d` | `128x128` | `true` | 8 | 14 | Varkul em Fúria Carmesim com olhos brilhantes e energia vermelha pulsante. |
| `prop-boss-portal` | `cenario` | Fase 2 | `2d` | `128x128` | `true` | 8 | 12 | Portão Duplo de Cobalto / Portal de Ascensão com runas giratórias brilhantes. |
| `prop-arena-pillar` | `cenario` | Fase 2 | `2d` | `64x96` | `false` | 1 | 0 | Pilar antigo destrutível da Câmara do Chefe (versão íntegra e rachada). |
| `vfx-polygon-shatter` | `vfx` | Fase 2 | `2d` | `128x128` | `true` | 8 | 18 | Estilhaçamento poligonal translúcido ciano/violeta estilo SAO ao derrotar inimigos/chefe. |
| `vfx-cobalt-shockwave` | `vfx` | Fase 2 | `2d` | `128x64` | `true` | 6 | 18 | Onda de choque cortante azul-cobalto disparada pela Nodachi de Varkul. |
| `vfx-sword-skill-crimson` | `vfx` | Fase 2 | `2d` | `128x128` | `true` | 6 | 20 | Corte pesado de aura carmesim com ondas de impacto para skills de alto dano. |
| `ui-boss-healthbar` | `ui` | Fase 2 | `svg` | `640x72` | `false` | 1 | 0 | Barra de HP empilhada de Chefe estilo SAO com indicador `x3/x2/x1` e moldura metálica. |
| `ui-boss-banner` | `ui` | Fase 2 | `svg` | `720x120` | `false` | 1 | 0 | Banner holográfico dramático de entrada de Chefe e notificação de *Last Attack Bonus*. |

### 6.4 Fase 3 — Árvore de Habilidades, Equipamentos & UI Avançada (12 Assets)

| `id` | `subcategoria` | `fase` | `tipo` | `dimensoes` | `animated` | `frames` | `fps` | `descricao` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `equip-coat-of-midnight` | `itens` | Fase 3 | `svg` | `64x64` | `false` | 1 | 0 | Ícone relíquia do *Sobretudo da Meia-Noite* (capa negra com detalhes prateados). |
| `equip-novice-iron-sword` | `itens` | Fase 3 | `svg` | `64x64` | `false` | 1 | 0 | Ícone de Espada de Ferro 1M com guarda simples e brilho metálico. |
| `equip-valbanna-rapier` | `itens` | Fase 3 | `svg` | `64x64` | `false` | 1 | 0 | Ícone de Rapieira elegante de guarda prateada e lâmina fina. |
| `equip-cobalt-greatsword` | `itens` | Fase 3 | `svg` | `64x64` | `false` | 1 | 0 | Ícone de Espada 2M pesada forjada em aço azul-cobalto. |
| `equip-blood-edge-ring` | `itens` | Fase 3 | `svg` | `48x48` | `false` | 1 | 0 | Ícone de anel raro com gema carmesim lapidada. |
| `item-explorer-diary` | `itens` | Fase 3 | `svg` | `48x48` | `false` | 1 | 0 | Ícone de diário de couro desgastado com selo da Vanguard. |
| `ui-skill-node-frame` | `ui` | Fase 3 | `svg` | `64x64` | `false` | 1 | 0 | Moldura hexagonal de nó da Árvore de Habilidades (bloqueado, disponível, adquirido). |
| `ui-icon-branch-weapon` | `ui` | Fase 3 | `svg` | `48x48` | `false` | 1 | 0 | Ícone vetorial de espadas cruzadas para o Ramo Maestria de Armas. |
| `ui-icon-branch-skill` | `ui` | Fase 3 | `svg` | `48x48` | `false` | 1 | 0 | Ícone vetorial de lâmina flamejante ciano para o Ramo Artes de Combate. |
| `ui-icon-branch-survival` | `ui` | Fase 3 | `svg` | `48x48` | `false` | 1 | 0 | Ícone vetorial de bússola/cristal para o Ramo Sobrevivência & Exploração. |
| `ui-icon-branch-passive` | `ui` | Fase 3 | `svg` | `48x48` | `false` | 1 | 0 | Ícone vetorial de escudo estrelado para o Ramo Passivas & Sinergias. |
| `ui-dialog-panel` | `ui` | Fase 3 | `svg` | `640x180` | `false` | 1 | 0 | Painel holográfico translúcido para diálogos de NPCs, Quadro de Rumores e Diários. |

---

### Resumo Quantitativo do GDD

- **Habilidades na Árvore:** `48` (12 por ramo, incluindo nó secreto `weapon-dual-blades` e ultimate `skill-starburst-tempest`).
- **Inimigos do Andar 1:** `3` comuns + `1` elite + `1` chefe multi-fase (`3` barras empilhadas).
- **Assets no Manifesto (`ASSET_MANIFEST`):** `56` assets totais (`10` Fase 0 | `24` Fase 1 | `10` Fase 2 | `12` Fase 3).

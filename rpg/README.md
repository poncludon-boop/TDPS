# SILLAGE — RPG monde ouvert (prototype PAS)

Prototype jouable en 3D (Three.js via CDN, aucun build) : un **monde ouvert** à explorer
dont les **combats** reprennent le gameplay **PAS** — tracé des déplacements tour par tour,
**résolution simultanée** des deux camps — et la mécanique **sillage** (cercle virtuel qui
rétrécit sur le pointeur à mesure que la distance est consommée).

## Lancer

Ouvrir `rpg/index.html` dans un navigateur (connexion Internet requise pour Three.js),
ou via GitHub Pages : `https://poncludon-boop.github.io/TDPS/rpg/`.

## Exploration

- **Monde continu** de 1200×1200 : plaines, forêts, rochers, le **Bourg de Sillage**
  (soigneur qui régénère les PV), trois zones hostiles.
- **ZQSD / WASD / flèches** : se déplacer · **Maj** : sprinter (consomme la réserve de sillage,
  qui régénère au repos) · **clic droit + glisser** : caméra · **molette** : zoom.
- **E** : interagir — soigneur, **coffres** (soins, +sillage, +dégâts).
- **Minimap** : village (vert), camps (rouge/violet), coffres (or), joueur (blanc).

## Combat PAS / sillage

À l'approche d'un camp (rayon d'aggro), passage en combat :

1. **Planification** : clic gauche près de soi puis **tracer** son déplacement — le
   **cercle de sillage, centré sur le pointeur, rétrécit** jusqu'à épuisement de la réserve
   (= endurance). Relâcher : fin du tracé.
2. **Postures** : ⚔ **Attaque** (frappe de zone à l'arrivée du tracé) · 🛡 **Parade**
   (dégâts échangés divisés par deux) · 🏃 **Fuite** (tracé sortant du cercle de combat =
   désengagement).
3. **Résolution simultanée** : le joueur et les ennemis suivent leur tracé **en même temps** ;
   tout contact échange des dégâts (une fois par paire et par tour).

L'IA ennemie trace vers le joueur (avec un peu de dispersion) et **fuit** sous 30 % de PV
(sauf le Colosse). Chaque tour restaure la réserve de sillage.

## Progression

- **XP** → niveaux : +PV max, +sillage max, +dégâts.
- **Ennemis** : Rôdeur (rapide, fragile), Bandit, Brigand (chef), **Colosse des Ruines**
  (boss blindé du camp violet sur la minimap).
- **Objectif** : nettoyer les trois camps — la victoire est annoncée quand le royaume est apaisé.
- Tomber au combat n'est pas définitif : le soigneur fait renaître au Bourg.

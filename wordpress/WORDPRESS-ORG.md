# Luvo Site Check op wordpress.org zetten

Alles staat klaar. De stappen hieronder moet je zelf doen, omdat het om je eigen account en wachtwoorden gaat.

## Wat er klaarstaat

- `luvo-site-check.zip`: de plugin. Getest in WordPress Playground op WordPress 7.2 (de nieuwste versie) met PHP 8.3, in het Engels en het Nederlands.
- `readme.txt`: "Tested up to: 7.2".
- De naam `luvo-site-check` is nog vrij op wordpress.org (gecontroleerd op 21 december 2026).
- `assets/`: het icoon (256 en 128 px), de banner (772×250 en 1544×500) en screenshot 1. Deze zet je pas na goedkeuring op wordpress.org. Ze horen niet in de zip.

## Stappen

1. **Maak een account** op https://login.wordpress.org/register. Kies een gebruikersnaam, bijvoorbeeld `luvo` of `tomkoopman`.
2. **Laat mij weten welke gebruikersnaam het is.** Die moet achter `Contributors:` in `readme.txt` staan. Nu staat daar `luvo`. Is dat niet jouw gebruikersnaam, dan pas ik het aan en maak ik een nieuwe zip.
3. **Zet twee-stapsverificatie (2FA) aan** op https://profiles.wordpress.org/me/profile/security. Zonder 2FA kun je geen plugin indienen.
4. **Dien de plugin in** op https://wordpress.org/plugins/developers/add/:
   - Upload `luvo-site-check.zip`.
   - Controleer dat de voorgestelde naam (slug) `luvo-site-check` is.
   - Vink de voorwaarden aan.
5. **De automatische check (Plugin Check)** draait direct bij het indienen. Bij een fout blokkeert hij de inzending. Stuur me dan een screenshot of de tekst, dan los ik het op. Een deel van die check kon ik zelf niet draaien, omdat die in de testomgeving vastloopt.
6. **De menselijke beoordeling** volgt binnen ongeveer een week. Je krijgt mail van plugins@wordpress.org. Stuur die door of plak hem hier, dan schrijf ik de wijzigingen en een antwoord.
7. **Na goedkeuring** krijg je een SVN-map. Maak op je profiel een apart SVN-wachtwoord aan. Ik zet de commando's klaar voor:
   - de code in `trunk/` en `tags/1.0.0/`
   - de bestanden uit `assets/` in `/assets`

   Het wachtwoord typ je zelf.

## Na publicatie

- De plugin is dan te vinden voor iedereen die in WordPress zoekt op "security check", "hidden text" of "prompt injection".
- Zet de link naar de wordpress.org-pagina op https://play.getluvo.nl/luvo-core/is-mijn-website-veilig, in plaats van de zip-download.

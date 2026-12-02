/**
 * The Edge TTS voices the factory knows (MoneyPrinterTurbo v1.3.11, app/services/data/azure_voices.json, without the
 * "-V2" voices, which need an Azure Speech key). Regenerate when factory/Dockerfile pins another version.
 * Per locale: "<Name>:<F|M>"; the voice id is "<locale>-<Name>Neural".
 */
const RAW: Readonly<Record<string, string>> = {
  'af-ZA': 'Adri:F Willem:M',
  'am-ET': 'Ameha:M Mekdes:F',
  'ar-AE': 'Fatima:F Hamdan:M',
  'ar-BH': 'Ali:M Laila:F',
  'ar-DZ': 'Amina:F Ismael:M',
  'ar-EG': 'Salma:F Shakir:M',
  'ar-IQ': 'Bassel:M Rana:F',
  'ar-JO': 'Sana:F Taim:M',
  'ar-KW': 'Fahed:M Noura:F',
  'ar-LB': 'Layla:F Rami:M',
  'ar-LY': 'Iman:F Omar:M',
  'ar-MA': 'Jamal:M Mouna:F',
  'ar-OM': 'Abdullah:M Aysha:F',
  'ar-QA': 'Amal:F Moaz:M',
  'ar-SA': 'Hamed:M Zariyah:F',
  'ar-SY': 'Amany:F Laith:M',
  'ar-TN': 'Hedi:M Reem:F',
  'ar-YE': 'Maryam:F Saleh:M',
  'az-AZ': 'Babek:M Banu:F',
  'bg-BG': 'Borislav:M Kalina:F',
  'bn-BD': 'Nabanita:F Pradeep:M',
  'bn-IN': 'Bashkar:M Tanishaa:F',
  'bs-BA': 'Goran:M Vesna:F',
  'ca-ES': 'Enric:M Joana:F',
  'cs-CZ': 'Antonin:M Vlasta:F',
  'cy-GB': 'Aled:M Nia:F',
  'da-DK': 'Christel:F Jeppe:M',
  'de-AT': 'Ingrid:F Jonas:M',
  'de-CH': 'Jan:M Leni:F',
  'de-DE': 'Amala:F Conrad:M FlorianMultilingual:M Katja:F Killian:M SeraphinaMultilingual:F',
  'el-GR': 'Athina:F Nestoras:M',
  'en-AU': 'Natasha:F William:M',
  'en-CA': 'Clara:F Liam:M',
  'en-GB': 'Libby:F Maisie:F Ryan:M Sonia:F Thomas:M',
  'en-HK': 'Sam:M Yan:F',
  'en-IE': 'Connor:M Emily:F',
  'en-IN': 'Neerja:F NeerjaExpressive:F Prabhat:M',
  'en-KE': 'Asilia:F Chilemba:M',
  'en-NG': 'Abeo:M Ezinne:F',
  'en-NZ': 'Mitchell:M Molly:F',
  'en-PH': 'James:M Rosa:F',
  'en-SG': 'Luna:F Wayne:M',
  'en-TZ': 'Elimu:M Imani:F',
  'en-US': 'Ana:F Andrew:M AndrewMultilingual:M Aria:F Ava:F AvaMultilingual:F Brian:M BrianMultilingual:M Christopher:M Emma:F EmmaMultilingual:F Eric:M Guy:M Jenny:F Michelle:F Roger:M Steffan:M',
  'en-ZA': 'Leah:F Luke:M',
  'es-AR': 'Elena:F Tomas:M',
  'es-BO': 'Marcelo:M Sofia:F',
  'es-CL': 'Catalina:F Lorenzo:M',
  'es-CO': 'Gonzalo:M Salome:F',
  'es-CR': 'Juan:M Maria:F',
  'es-CU': 'Belkys:F Manuel:M',
  'es-DO': 'Emilio:M Ramona:F',
  'es-EC': 'Andrea:F Luis:M',
  'es-ES': 'Alvaro:M Elvira:F Ximena:F',
  'es-GQ': 'Javier:M Teresa:F',
  'es-GT': 'Andres:M Marta:F',
  'es-HN': 'Carlos:M Karla:F',
  'es-MX': 'Dalia:F Jorge:M',
  'es-NI': 'Federico:M Yolanda:F',
  'es-PA': 'Margarita:F Roberto:M',
  'es-PE': 'Alex:M Camila:F',
  'es-PR': 'Karina:F Victor:M',
  'es-PY': 'Mario:M Tania:F',
  'es-SV': 'Lorena:F Rodrigo:M',
  'es-US': 'Alonso:M Paloma:F',
  'es-UY': 'Mateo:M Valentina:F',
  'es-VE': 'Paola:F Sebastian:M',
  'et-EE': 'Anu:F Kert:M',
  'fa-IR': 'Dilara:F Farid:M',
  'fi-FI': 'Harri:M Noora:F',
  'fil-PH': 'Angelo:M Blessica:F',
  'fr-BE': 'Charline:F Gerard:M',
  'fr-CA': 'Antoine:M Jean:M Sylvie:F Thierry:M',
  'fr-CH': 'Ariane:F Fabrice:M',
  'fr-FR': 'Denise:F Eloise:F Henri:M RemyMultilingual:M VivienneMultilingual:F',
  'ga-IE': 'Colm:M Orla:F',
  'gl-ES': 'Roi:M Sabela:F',
  'gu-IN': 'Dhwani:F Niranjan:M',
  'he-IL': 'Avri:M Hila:F',
  'hi-IN': 'Madhur:M Swara:F',
  'hr-HR': 'Gabrijela:F Srecko:M',
  'hu-HU': 'Noemi:F Tamas:M',
  'id-ID': 'Ardi:M Gadis:F',
  'is-IS': 'Gudrun:F Gunnar:M',
  'it-IT': 'Diego:M Elsa:F GiuseppeMultilingual:M Isabella:F',
  'iu-Cans-CA': 'Siqiniq:F Taqqiq:M',
  'iu-Latn-CA': 'Siqiniq:F Taqqiq:M',
  'ja-JP': 'Keita:M Nanami:F',
  'jv-ID': 'Dimas:M Siti:F',
  'ka-GE': 'Eka:F Giorgi:M',
  'kk-KZ': 'Aigul:F Daulet:M',
  'km-KH': 'Piseth:M Sreymom:F',
  'kn-IN': 'Gagan:M Sapna:F',
  'ko-KR': 'HyunsuMultilingual:M InJoon:M SunHi:F',
  'lo-LA': 'Chanthavong:M Keomany:F',
  'lt-LT': 'Leonas:M Ona:F',
  'lv-LV': 'Everita:F Nils:M',
  'mk-MK': 'Aleksandar:M Marija:F',
  'ml-IN': 'Midhun:M Sobhana:F',
  'mn-MN': 'Bataa:M Yesui:F',
  'mr-IN': 'Aarohi:F Manohar:M',
  'ms-MY': 'Osman:M Yasmin:F',
  'mt-MT': 'Grace:F Joseph:M',
  'my-MM': 'Nilar:F Thiha:M',
  'nb-NO': 'Finn:M Pernille:F',
  'ne-NP': 'Hemkala:F Sagar:M',
  'nl-BE': 'Arnaud:M Dena:F',
  'nl-NL': 'Colette:F Fenna:F Maarten:M',
  'pl-PL': 'Marek:M Zofia:F',
  'ps-AF': 'GulNawaz:M Latifa:F',
  'pt-BR': 'Antonio:M Francisca:F ThalitaMultilingual:F',
  'pt-PT': 'Duarte:M Raquel:F',
  'ro-RO': 'Alina:F Emil:M',
  'ru-RU': 'Dmitry:M Svetlana:F',
  'si-LK': 'Sameera:M Thilini:F',
  'sk-SK': 'Lukas:M Viktoria:F',
  'sl-SI': 'Petra:F Rok:M',
  'so-SO': 'Muuse:M Ubax:F',
  'sq-AL': 'Anila:F Ilir:M',
  'sr-RS': 'Nicholas:M Sophie:F',
  'su-ID': 'Jajang:M Tuti:F',
  'sv-SE': 'Mattias:M Sofie:F',
  'sw-KE': 'Rafiki:M Zuri:F',
  'sw-TZ': 'Daudi:M Rehema:F',
  'ta-IN': 'Pallavi:F Valluvar:M',
  'ta-LK': 'Kumar:M Saranya:F',
  'ta-MY': 'Kani:F Surya:M',
  'ta-SG': 'Anbu:M Venba:F',
  'te-IN': 'Mohan:M Shruti:F',
  'th-TH': 'Niwat:M Premwadee:F',
  'tr-TR': 'Ahmet:M Emel:F',
  'uk-UA': 'Ostap:M Polina:F',
  'ur-IN': 'Gul:F Salman:M',
  'ur-PK': 'Asad:M Uzma:F',
  'uz-UZ': 'Madina:F Sardor:M',
  'vi-VN': 'HoaiMy:F NamMinh:M',
  'zh-CN': 'Xiaoxiao:F Xiaoyi:F Yunjian:M Yunxi:M Yunxia:M Yunyang:M',
  'zh-CN-liaoning': 'Xiaobei:F',
  'zh-CN-shaanxi': 'Xiaoni:F',
  'zh-HK': 'HiuGaai:F HiuMaan:F WanLung:M',
  'zh-TW': 'HsiaoChen:F HsiaoYu:F YunJhe:M',
  'zu-ZA': 'Thando:F Themba:M',
};

export interface EdgeVoice {
  /** The id the factory takes, such as "pt-BR-FranciscaNeural". */
  id: string;
  locale: string;
  /** "Francisca (female)". */
  label: string;
}

const split = (name: string) => name.replace(/([a-z])([A-Z])/g, '$1 $2');

export const EDGE_VOICES: readonly EdgeVoice[] = Object.entries(RAW).flatMap(([locale, list]) =>
  list.split(' ').map((entry) => {
    const [name = '', gender] = entry.split(':');
    return { id: `${locale}-${name}Neural`, locale, label: `${split(name)} (${gender === 'F' ? 'female' : 'male'})` };
  }),
);

const names = new Intl.DisplayNames(['en'], { type: 'language' });

/** "Brazilian Portuguese (pt-BR)". */
export function localeLabel(locale: string): string {
  try {
    const name = names.of(locale);
    return name && name !== locale ? `${name} (${locale})` : locale;
  } catch {
    return locale;
  }
}

/** The locales that have voices, sorted by their English name. */
export const EDGE_LOCALES: readonly { locale: string; label: string }[] = Object.keys(RAW)
  .map((locale) => ({ locale, label: localeLabel(locale) }))
  .toSorted((a, b) => a.label.localeCompare(b.label, 'en'));

export function edgeVoice(id: string): EdgeVoice | undefined {
  return EDGE_VOICES.find((v) => v.id === id);
}

export function edgeVoicesOf(locale: string): EdgeVoice[] {
  return EDGE_VOICES.filter((v) => v.locale === locale);
}

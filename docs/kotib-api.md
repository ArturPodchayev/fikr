# Kotib API — документация

REST API для распознавания (STT) и озвучки (TTS) речи. Адреса совместимы с OpenAI.

> Собрано 18.12.2026 со страниц platform.kotib.ai: [Документация](https://platform.kotib.ai/ru/docs), [Речь в текст](https://platform.kotib.ai/ru/stt), [Текст в речь](https://platform.kotib.ai/ru/tts), [Цены](https://platform.kotib.ai/ru/pricing).

## Содержание

- [Быстрый старт](#быстрый-старт)
- [Аутентификация](#аутентификация)
- [Эндпоинты](#эндпоинты)
- [Модели и цены](#модели-и-цены)
- [Список моделей и голосов](#список-моделей-и-голосов)
- [Текст в речь](#текст-в-речь)
- [Речь в текст](#речь-в-текст)
- [Ошибки](#ошибки)
- [Лимиты](#лимиты)
- [Что не описано на сайте](#что-не-описано-на-сайте)
- [Поддержка](#поддержка)

## Быстрый старт

Базовый адрес:

```
https://api-platform.kotib.ai/v1
```

1. Создайте API-ключ: <https://platform.kotib.ai/ru/keys>.
2. Пополните баланс: <https://platform.kotib.ai/ru/billing>. Стоимость каждого запроса списывается с него.
3. Отправьте первый запрос:

```bash
curl "https://api-platform.kotib.ai/v1/models" \
  -H "Authorization: Bearer YOUR_API_KEY"
```

## Аутентификация

Все запросы требуют API-ключ в заголовке `Authorization`:

```
Authorization: Bearer YOUR_API_KEY
```

**Важно:** храните ключ в секрете, не размещайте его во фронтенд-коде или публичных репозиториях. В примерах на JavaScript и Python ключ берётся из переменной окружения `KOTIB_API_KEY`.

## Эндпоинты

| Метод | Путь | Назначение |
|---|---|---|
| `GET` | `/v1/models` | Список моделей |
| `GET` | `/v1/voices` | Список голосов |
| `POST` | `/v1/audio/speech` | Текст в речь |
| `POST` | `/v1/audio/transcriptions` | Речь в текст |

## Модели и цены

| Модель | Задача | Языки | Цена |
|---|---|---|---|
| `kotib-stt` | Речь в текст | uz, ru, en | 300 сум / минута (посекундно, 5 сум за секунду) |
| `kotib-stt-light` | Речь в текст, для чёткой узбекской речи | uz | 100 сум / минута (посекундно) |
| `kotib-tts-operator` | Текст в речь, голос оператора | uz, ru | 500 сум / 1 000 символов |

Оплачиваются только успешные запросы.

### Сравнение STT-моделей

| Возможность | `kotib-stt` | `kotib-stt-light` |
|---|---|---|
| Языки | uz, ru, en | uz |
| `keyterms[]` | Да | Пропускается |
| `prompt` | Да | Нет |
| Время сегментов (`segment`) | Да, деление по паузам | Да |
| Время слов (`word`) | Нет, ошибка 400 | Да |
| `diarize` | Да, только стерео | Нет |

## Список моделей и голосов

```bash
curl "https://api-platform.kotib.ai/v1/models" \
  -H "Authorization: Bearer YOUR_API_KEY"
```

```bash
curl "https://api-platform.kotib.ai/v1/voices?size=100" \
  -H "Authorization: Bearer YOUR_API_KEY"
```

## Текст в речь

`POST /v1/audio/speech`, тело в формате `application/json`. В ответ приходит аудиофайл.

### Параметры

Отдельной таблицы параметров TTS на сайте нет, она составлена по примерам и форме на странице «Текст в речь».

| Параметр | Описание |
|---|---|
| `model` | `kotib-tts-operator` |
| `voice` | Голос. В примерах `higher`, остальные смотрите в `GET /v1/voices` |
| `input` | Текст для озвучки, до 1 000 символов |
| `response_format` | Формат аудио. В примерах `mp3`; в форме на сайте есть MP3, WAV и OGG |

### cURL

```bash
curl -X POST https://api-platform.kotib.ai/v1/audio/speech \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
  "model": "kotib-tts-operator",
  "voice": "higher",
  "input": "Assalomu alaykum!",
  "response_format": "mp3"
}' \
  -o speech.mp3
```

### JavaScript

```javascript
const res = await fetch("https://api-platform.kotib.ai/v1/audio/speech", {
  method: "POST",
  headers: {
    Authorization: "Bearer " + process.env.KOTIB_API_KEY,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    "model": "kotib-tts-operator",
    "voice": "higher",
    "input": "Assalomu alaykum!",
    "response_format": "mp3"
  }),
});
const audio = Buffer.from(await res.arrayBuffer());
```

### Python

```python
import os, requests

res = requests.post(
    "https://api-platform.kotib.ai/v1/audio/speech",
    headers={"Authorization": f"Bearer {os.environ['KOTIB_API_KEY']}"},
    json={
      "model": "kotib-tts-operator",
      "voice": "higher",
      "input": "Assalomu alaykum!",
      "response_format": "mp3"
    },
)
open("speech.mp3", "wb").write(res.content)
```

## Речь в текст

`POST /v1/audio/transcriptions`, тело в формате `multipart/form-data`.

### Параметры

| Параметр | Описание |
|---|---|
| `file` | Аудиофайл. В форме на сайте: MP3, WAV, M4A, OGG, FLAC, до 5 минут и 25 МБ |
| `model` | `kotib-stt` (узбекский, русский, английский) или `kotib-stt-light` (узбекский, дешевле) |
| `language` | `uz`, `ru`, `en`. Если пусто, язык определяется сам |
| `keyterms[]` | Слова, которые нужно распознать: имена, продукты, термины. Поле повторяется для каждого слова: до 50 слов, каждое до 50 символов. `kotib-stt` их использует, `kotib-stt-light` пропускает |
| `prompt` | Только `kotib-stt`: строки `Company name: …` и `Vocabulary: a, b`, всего до 300 символов. Другой текст получает `400 invalid_prompt`. Для списка слов удобнее `keyterms[]` |
| `response_format` | `json`: только текст. `verbose_json`: ещё сегменты и слова со временем |
| `timestamp_granularities[]` | `segment`: обе модели. `word`: только `kotib-stt-light`. Сегменты `kotib-stt` делятся по паузам |
| `diarize` | Только `kotib-stt` и только стерео (2 канала): один говорящий на канал (`S1`, `S2`). Моно-аудио получает `400 unsupported_option` |

### cURL

```bash
curl -X POST https://api-platform.kotib.ai/v1/audio/transcriptions \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -F "file=@speech.mp3" \
  -F "model=kotib-stt" \
  -F "language=uz" \
  --form-string 'keyterms[]=Kotib AI' \
  --form-string 'keyterms[]=Chilonzor'
```

### JavaScript

```javascript
import { readFile } from "node:fs/promises";

const form = new FormData();
form.append("file", new Blob([await readFile("audio.mp3")]), "audio.mp3");
form.append("model", "kotib-stt");
form.append("response_format", "verbose_json");

const res = await fetch("https://api-platform.kotib.ai/v1/audio/transcriptions", {
  method: "POST",
  headers: { Authorization: "Bearer " + process.env.KOTIB_API_KEY },
  body: form,
});
const data = await res.json();
```

### Python

```python
import os, requests

with open("audio.mp3", "rb") as f:
    res = requests.post(
        "https://api-platform.kotib.ai/v1/audio/transcriptions",
        headers={"Authorization": f"Bearer {os.environ['KOTIB_API_KEY']}"},
        files={"file": f},
        data={"model": "kotib-stt", "response_format": "verbose_json"},
    )
data = res.json()
```

### Ответ `json`

```json
{ "text": "Assalomu alaykum!" }
```

### Ответ `verbose_json`

Пример для `kotib-stt-light` с `timestamp_granularities[]=word`:

```json
{
  "text": "Kotib AI bilan gaplashing",
  "language": "uz",
  "duration": 1.9,
  "segments": [{ "id": 0, "start": 0, "end": 1.9, "text": "Kotib AI bilan gaplashing" }],
  "words": [
    { "word": "Kotib", "start": 0.1, "end": 0.5 },
    { "word": "AI", "start": 0.5, "end": 0.8 },
    { "word": "bilan", "start": 0.9, "end": 1.2 },
    { "word": "gaplashing", "start": 1.2, "end": 1.9 }
  ]
}
```

## Ошибки

| Код | Причина |
|---|---|
| `400` | Неверный параметр, или модель его не поддерживает (например, `word` с `kotib-stt`) |
| `401` | Ключа нет, он неверный или отозван |
| `402` | Недостаточно средств |
| `413` | Текст длиннее 1 000 символов или файл слишком большой |
| `422` | Неверный голос, язык или формат файла |
| `429` | Слишком много запросов: до 60 в минуту |
| `502` | Модель сейчас не отвечает; деньги не списываются |

Названные в документации коды для `400`: `invalid_prompt`, `unsupported_option`.

## Лимиты

| Что | Лимит |
|---|---|
| Запросы | 60 в минуту |
| Текст для TTS | 1 000 символов |
| Аудио для STT (указано в форме на сайте) | 5 минут, 25 МБ |
| `keyterms[]` | 50 слов, каждое до 50 символов |
| `prompt` | 300 символов |

## Что не описано на сайте

- Формат ответов `GET /v1/models` и `GET /v1/voices`, полный список голосов и параметры пагинации, кроме `size`.
- Формат тела ошибки.
- Действуют ли лимиты 5 минут и 25 МБ для самого API: они указаны только в веб-форме.
- Точные значения `response_format` для WAV и OGG в TTS.
- Какие параметры обязательны и значения по умолчанию.
- Пример ответа с `diarize`: где именно приходят метки `S1` и `S2`.
- На что считается лимит 60 запросов в минуту: на ключ или на аккаунт.

## Поддержка

Telegram: <https://t.me/kotibsupport>

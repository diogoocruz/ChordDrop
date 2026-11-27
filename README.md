# ChordDrop

Editor de cifras que corre no navegador. Escreve ou cola a letra, coloca acordes sobre as palavras e transpõe a música por semitons. O rascunho é guardado no navegador.

[Usar o ChordDrop](https://diogoocruz.github.io/ChordDrop/)

## Correr localmente

Serve a pasta do repositório com um servidor HTTP estático. Com Python instalado:

~~~sh
python -m http.server 4173 --bind 127.0.0.1
~~~

Abre [o editor local](http://127.0.0.1:4173/).

## Ficheiros

- **ChordDrop (.chorddrop / .json)** mantém a letra, as posições, a biblioteca, os padrões e a formatação.
- **ChordPro (.cho / .chordpro / .chopro / .pro)** usa acordes inline, como em [Am]Primeira linha.
- **TXT** importa letra simples e exporta a cifra em texto monoespaçado.
- **HTML do ChordDrop antigo** importa a cifra e estima as posições a partir do ficheiro original.
- **PDF** mostra a cifra paginada em A4 com os controlos de formatação ao lado. O ficheiro é gerado no navegador com [jsPDF](https://github.com/parallax/jsPDF), incluído em `vendor/`, por isso não leva o endereço da página nem a data.

Executa os testes do modelo com Node.js instalado:

~~~sh
node --test song.test.js
~~~

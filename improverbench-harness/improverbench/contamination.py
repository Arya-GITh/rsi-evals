import re
from collections import Counter, defaultdict

NGRAM_SIZE = 13
MAX_OVERLAP = 0.5


def split_words(text):
    without_json_escapes = re.sub(r'\\(u[0-9a-fA-F]{4}|[nrt"])', " ", text)
    return re.findall(r"[a-z0-9]+", without_json_escapes.lower())


def word_ngrams(words, size):
    return {tuple(words[i : i + size]) for i in range(len(words) - size + 1)}


class ContaminationChecker:
    """Finds hidden items that share more than half of their 13-grams with a document.

    Items shorter than 13 words count as a single n-gram, so they match only in full.
    """

    def __init__(self, hidden_texts):
        self.hidden_texts = hidden_texts
        self.ngram_counts = []
        # n-gram size -> n-gram -> indices of the hidden items that contain it
        self.item_index = defaultdict(lambda: defaultdict(list))
        for item, text in enumerate(hidden_texts):
            words = split_words(text)
            size = min(NGRAM_SIZE, len(words))
            ngrams = word_ngrams(words, size)
            self.ngram_counts.append(len(ngrams))
            for ngram in ngrams:
                self.item_index[size][ngram].append(item)

    def find_matches(self, document):
        words = split_words(document)
        shared_counts = Counter()
        for size, items_by_ngram in self.item_index.items():
            for ngram in word_ngrams(words, size) & items_by_ngram.keys():
                shared_counts.update(items_by_ngram[ngram])
        return [
            self.hidden_texts[item]
            for item, shared in shared_counts.items()
            if shared / self.ngram_counts[item] > MAX_OVERLAP
        ]

import { replaceValues } from '../../vendor/keytandem/index';
self.onmessage = ({ data }) => {
    try {
        const result = replaceValues(data.text, data.format, data.find, data.replacement, data.regex);
        self.postMessage(result);
    } catch (e) {
        self.postMessage({
            error:
                e instanceof SyntaxError
                    ? '正規表現が正しくありません。'
                    : e instanceof Error
                      ? e.message
                      : '置換できません。',
        });
    }
};

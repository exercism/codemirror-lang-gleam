import { parser } from "./lezer/parser.js";
import {
  LRLanguage,
  LanguageSupport,
  delimitedIndent,
  foldInside,
  foldNodeProp,
  indentNodeProp,
} from "@codemirror/language";
import { styleTags, tags as t } from "@lezer/highlight";
import { gleamCompletion } from "./complete.js";

export const lezerParser = parser;

export const gleamLanguage = LRLanguage.define({
  parser: parser.configure({
    props: [
      styleTags({
        Comment: t.comment,
        "Number Decimal Hex Octal Binary Float": t.number,
        String: t.string,
        UppercaseIdentifier: t.typeName,
        "TypeName ConstructorName": t.definition(t.typeName),
        TypeVariable: t.typeName,
        Keyword: t.keyword,
        VariableName: t.variableName,
        VariableDefinition: t.definition(t.variableName),
        FunctionName: t.function(t.definition(t.variableName)),
        "FunctionCall/VariableName": t.function(t.variableName),
        PropertyName: t.propertyName,
        "FunctionCall/FieldAccess/PropertyName": t.function(t.propertyName),
        Label: t.labelName,
        ModuleName: t.namespace,
        Operator: t.operator,
        "( )": t.paren,
        "[ ]": t.squareBracket,
        "{ }": t.brace,
      }),
      indentNodeProp.add({
        "Block CaseBody TypeBody": delimitedIndent({ closing: "}" }),
        "ParenthesizedItems ParameterList ConstructorFields": delimitedIndent({ closing: ")" }),
        ListItems: delimitedIndent({ closing: "]" }),
      }),
      foldNodeProp.add({
        "Block CaseBody TypeBody ParenthesizedItems ParameterList ConstructorFields ListItems": foldInside,
      }),
    ],
  }),
  languageData: {
    closeBrackets: { brackets: ["(", "[", "{", '"'] },
    commentTokens: { line: "//" },
    indentOnInput: /^\s*[\}\]\)]$/,
  },
});

export function gleam(config = {}) {
  let lang = gleamLanguage;
  return new LanguageSupport(
    lang,
    gleamCompletion.map((source) => gleamLanguage.data.of({ autocomplete: source }))
  );
}

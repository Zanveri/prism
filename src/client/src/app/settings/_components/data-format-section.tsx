import { Button, Field, FieldLabel, Select, UndoIcon } from "@/components/ui";

import {
  binaryFormatModes,
  booleanFormatModes,
  dateFormatModes,
  decimalFormatModes,
  defaultDataFormat,
  formatBinaryValue,
  formatBooleanValue,
  formatDateValue,
  formatDecimalValue,
  formatIntegerValue,
  formatTimestampValue,
  formatTimeValue,
  integerGroupSizes,
  integerGroupingModes,
  timeFormatModes,
  timestampFormatModes,
  type BinaryFormatMode,
  type BooleanFormatMode,
  type DateFormatMode,
  type DecimalFormatMode,
  type IntegerGroupSize,
  type IntegerGroupingMode,
  type TimeFormatMode,
  type TimestampFormatMode,
} from "../_lib/data-format";
import { settingsCopy } from "../_lib/settings.copy";
import { usePreferences } from "../_lib/use-preferences";

const copy = settingsCopy.results.dataFormat;

const booleanOptions = booleanFormatModes.map((value) => ({ value, label: copy.boolean.options[value] }));
const integerOptions = integerGroupingModes.map((value) => ({ value, label: copy.integer.options[value] }));
const groupSizeOptions = integerGroupSizes.map((value) => ({ value: String(value), label: copy.integer.groupSizeDigits(value) }));
const decimalOptions = decimalFormatModes.map((value) => ({ value, label: copy.decimal.options[value] }));
const decimalPlacesOptions = [
  { value: "auto", label: copy.decimal.placesAuto },
  ...Array.from({ length: 9 }, (_, places) => ({ value: String(places), label: copy.decimal.placesCount(places) })),
];
const dateOptions = dateFormatModes.map((value) => ({ value, label: copy.date.options[value] }));
const timestampOptions = timestampFormatModes.map((value) => ({ value, label: copy.timestamp.options[value] }));
const timeOptions = timeFormatModes.map((value) => ({ value, label: copy.time.options[value] }));
const binaryOptions = binaryFormatModes.map((value) => ({ value, label: copy.binary.options[value] }));

/**
 * Formatação de tipos de dados na grade de resultados (Configurações › Resultados).
 * Todos os tipos vêm sem formatação por padrão, exceto booleano que vem como caixinha interativa (`[x]` / `[ ]`).
 */
export function DataFormatSection() {
  const { preferences, update } = usePreferences();
  const format = preferences.dataFormat;

  const isModified =
    format.boolean !== defaultDataFormat.boolean ||
    format.integerGrouping !== defaultDataFormat.integerGrouping ||
    format.integerGroupSize !== defaultDataFormat.integerGroupSize ||
    format.decimal !== defaultDataFormat.decimal ||
    format.decimalPlaces !== defaultDataFormat.decimalPlaces ||
    format.date !== defaultDataFormat.date ||
    format.timestamp !== defaultDataFormat.timestamp ||
    format.time !== defaultDataFormat.time ||
    format.binary !== defaultDataFormat.binary;

  return (
    <div data-data-format-section className="flex flex-col gap-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">{copy.title}</h3>
        {isModified ? (
          <Button type="button" variant="secondary" size="compact" onClick={() => update({ dataFormat: defaultDataFormat })} className="h-7 px-2.5 text-xs">
            <UndoIcon className="size-3.5" />
            {copy.resetAll}
          </Button>
        ) : null}
      </div>
      <p className="-mt-1.5 text-xs text-muted">{copy.hint}</p>

      <div className="grid max-w-3xl grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-4">
        {/* Booleano */}
        <Field>
          <FieldLabel htmlFor="cfg-fmt-boolean">{copy.boolean.label}</FieldLabel>
          <Select
            id="cfg-fmt-boolean"
            value={format.boolean}
            options={booleanOptions}
            onChange={(value) => {
              if ((booleanFormatModes as readonly string[]).includes(value)) update({ dataFormat: { boolean: value as BooleanFormatMode } });
            }}
          />
          <p className="text-xs text-muted">
            {copy.samplePrefix}{" "}
            <span className="font-mono text-ink">
              {formatBooleanValue("true", format.boolean)} / {formatBooleanValue("false", format.boolean)}
            </span>
          </p>
          {format.boolean === "checkbox" ? <p className="text-xs text-muted">{copy.boolean.hint}</p> : null}
        </Field>

        {/* Inteiros */}
        <Field>
          <FieldLabel htmlFor="cfg-fmt-integer">{copy.integer.label}</FieldLabel>
          <Select
            id="cfg-fmt-integer"
            value={format.integerGrouping}
            options={integerOptions}
            onChange={(value) => {
              if ((integerGroupingModes as readonly string[]).includes(value)) update({ dataFormat: { integerGrouping: value as IntegerGroupingMode } });
            }}
          />
          {format.integerGrouping !== "none" ? (
            <div className="mt-1 flex items-center gap-2">
              <span className="text-xs text-muted">{copy.integer.groupSizeLabel}</span>
              <div className="w-32">
                <Select
                  id="cfg-fmt-integer-group-size"
                  aria-label={copy.integer.groupSizeLabel}
                  value={String(format.integerGroupSize)}
                  options={groupSizeOptions}
                  onChange={(value) => {
                    const parsed = Number(value);
                    if (parsed === 3 || parsed === 4) update({ dataFormat: { integerGroupSize: parsed as IntegerGroupSize } });
                  }}
                />
              </div>
            </div>
          ) : null}
          <p className="text-xs text-muted">
            {copy.samplePrefix} <span className="font-mono text-ink">{formatIntegerValue("8443528254", format.integerGrouping, format.integerGroupSize)}</span>
          </p>
        </Field>

        {/* Decimais */}
        <Field>
          <FieldLabel htmlFor="cfg-fmt-decimal">{copy.decimal.label}</FieldLabel>
          <Select
            id="cfg-fmt-decimal"
            value={format.decimal}
            options={decimalOptions}
            onChange={(value) => {
              if ((decimalFormatModes as readonly string[]).includes(value)) update({ dataFormat: { decimal: value as DecimalFormatMode } });
            }}
          />
          {format.decimal !== "none" ? (
            <div className="mt-1 flex items-center gap-2">
              <span className="text-xs text-muted">{copy.decimal.placesLabel}</span>
              <div className="w-44">
                <Select
                  id="cfg-fmt-decimal-places"
                  aria-label={copy.decimal.placesLabel}
                  value={format.decimalPlaces === null ? "auto" : String(format.decimalPlaces)}
                  options={decimalPlacesOptions}
                  onChange={(value) => {
                    if (value === "auto") update({ dataFormat: { decimalPlaces: null } });
                    else {
                      const parsed = Number(value);
                      if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 8) update({ dataFormat: { decimalPlaces: parsed } });
                    }
                  }}
                />
              </div>
            </div>
          ) : null}
          <p className="text-xs text-muted">
            {copy.samplePrefix} <span className="font-mono text-ink">{formatDecimalValue("1234567.89", format.decimal, format.decimalPlaces)}</span>
          </p>
        </Field>

        {/* Data */}
        <Field>
          <FieldLabel htmlFor="cfg-fmt-date">{copy.date.label}</FieldLabel>
          <Select
            id="cfg-fmt-date"
            value={format.date}
            options={dateOptions}
            onChange={(value) => {
              if ((dateFormatModes as readonly string[]).includes(value)) update({ dataFormat: { date: value as DateFormatMode } });
            }}
          />
          <p className="text-xs text-muted">
            {copy.samplePrefix} <span className="font-mono text-ink">{formatDateValue("2026-12-09", format.date)}</span>
          </p>
        </Field>

        {/* Data e hora */}
        <Field>
          <FieldLabel htmlFor="cfg-fmt-timestamp">{copy.timestamp.label}</FieldLabel>
          <Select
            id="cfg-fmt-timestamp"
            value={format.timestamp}
            options={timestampOptions}
            onChange={(value) => {
              if ((timestampFormatModes as readonly string[]).includes(value)) update({ dataFormat: { timestamp: value as TimestampFormatMode } });
            }}
          />
          <p className="text-xs text-muted">
            {copy.samplePrefix} <span className="font-mono text-ink">{formatTimestampValue("2026-12-09 15:46:14.502", format.timestamp)}</span>
          </p>
        </Field>

        {/* Hora */}
        <Field>
          <FieldLabel htmlFor="cfg-fmt-time">{copy.time.label}</FieldLabel>
          <Select
            id="cfg-fmt-time"
            value={format.time}
            options={timeOptions}
            onChange={(value) => {
              if ((timeFormatModes as readonly string[]).includes(value)) update({ dataFormat: { time: value as TimeFormatMode } });
            }}
          />
          <p className="text-xs text-muted">
            {copy.samplePrefix} <span className="font-mono text-ink">{formatTimeValue("15:46:14.502", format.time)}</span>
          </p>
        </Field>

        {/* Binário */}
        <Field>
          <FieldLabel htmlFor="cfg-fmt-binary">{copy.binary.label}</FieldLabel>
          <Select
            id="cfg-fmt-binary"
            value={format.binary}
            options={binaryOptions}
            onChange={(value) => {
              if ((binaryFormatModes as readonly string[]).includes(value)) update({ dataFormat: { binary: value as BinaryFormatMode } });
            }}
          />
          <p className="text-xs text-muted">
            {copy.samplePrefix} <span className="font-mono text-ink">{formatBinaryValue("0x48656C6C6F", format.binary)}</span>
          </p>
        </Field>
      </div>
    </div>
  );
}

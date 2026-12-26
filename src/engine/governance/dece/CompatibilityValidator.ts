// ============================================================================
// THIÊN ĐẠO V1.3 – DECE COMPATIBILITY VALIDATOR
// Validates records against component profiles (required fields, types, bounds,
// allowedValues, custom validators) cleanly without mutating the input record.
// ============================================================================

import { getValueAtPath } from './SourceAuthorityManager';
import type {
  DeceComponentProfile,
  DeceExecutionContext,
  DeceFieldKind,
  DeceValidationIssue,
} from './deceTypes';

function matchesFieldKind(val: unknown, kind: DeceFieldKind): boolean {
  if (kind === 'any') return true;
  if (kind === 'string') return typeof val === 'string';
  if (kind === 'number') return typeof val === 'number' && Number.isFinite(val);
  if (kind === 'boolean') return typeof val === 'boolean';
  if (kind === 'array') return Array.isArray(val);
  if (kind === 'object') return typeof val === 'object' && val !== null && !Array.isArray(val);
  return true;
}

export class CompatibilityValidator {
  validate(
    profile: DeceComponentProfile,
    record: Record<string, unknown>,
    ctx: DeceExecutionContext
  ): DeceValidationIssue[] {
    const issues: DeceValidationIssue[] = [];

    for (const spec of profile.fields) {
      const val = getValueAtPath(record, spec.path);

      if (val === undefined || val === null) {
        if (spec.required) {
          issues.push({
            code: 'dece.missing_required_field',
            severity: spec.doNotFabricate ? 'critical' : 'major',
            fieldPath: spec.path,
            message: `${profile.componentType} missing required field "${spec.path}".`,
            quarantineRecommended: Boolean(spec.doNotFabricate),
            actual: val,
            expected: spec.kind,
          });
        }
        continue;
      }

      if (!matchesFieldKind(val, spec.kind)) {
        issues.push({
          code: 'dece.invalid_field_type',
          severity: 'critical',
          fieldPath: spec.path,
          message: `${profile.componentType}.${spec.path} expected ${spec.kind}, got ${Array.isArray(val) ? 'array' : typeof val}.`,
          quarantineRecommended: true,
          actual: val,
          expected: spec.kind,
        });
        continue;
      }

      if (spec.kind === 'number' && typeof val === 'number') {
        if (spec.integer && !Number.isInteger(val)) {
          issues.push({
            code: 'dece.non_integer_field',
            severity: 'major',
            fieldPath: spec.path,
            message: `${profile.componentType}.${spec.path} must be an integer (got ${val}).`,
            actual: val,
          });
        }
        if (spec.min !== undefined && val < spec.min) {
          issues.push({
            code: 'dece.below_min_bound',
            severity: 'critical',
            fieldPath: spec.path,
            message: `${profile.componentType}.${spec.path}=${val} is below minimum ${spec.min}.`,
            quarantineRecommended: true,
            actual: val,
            expected: `>= ${spec.min}`,
          });
        }
        if (spec.max !== undefined && val > spec.max) {
          issues.push({
            code: 'dece.above_max_bound',
            severity: 'major',
            fieldPath: spec.path,
            message: `${profile.componentType}.${spec.path}=${val} exceeds maximum ${spec.max}.`,
            actual: val,
            expected: `<= ${spec.max}`,
          });
        }
      }

      if (spec.allowedValues && !spec.allowedValues.includes(val)) {
        issues.push({
          code: 'dece.invalid_enum_value',
          severity: 'major',
          fieldPath: spec.path,
          message: `${profile.componentType}.${spec.path}="${String(val)}" is not in allowed values.`,
          actual: val,
          expected: spec.allowedValues,
        });
      }

      if (spec.deprecated && spec.replacedBy) {
        issues.push({
          code: 'dece.deprecated_field_present',
          severity: 'info',
          fieldPath: spec.path,
          message: `${profile.componentType}.${spec.path} is deprecated in favor of "${spec.replacedBy}" (preserved safely).`,
        });
      }
    }

    if (profile.customValidate) {
      issues.push(...profile.customValidate(record, ctx));
    }

    return issues;
  }
}

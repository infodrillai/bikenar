import { Box, Input, Menu } from '@mantine/core';
import { ChevronDown } from "lucide-react";


export default function OutletFilter({
  value, onChange, data, w = 190, 'aria-label': label, ...props
}) {
  const all = data.find(option => option.value === 'all');
  const outlets = data.filter(option => option.value !== 'all');
  const allSelected = value === 'all';
  const selected = allSelected ? outlets : outlets.filter(option => value.split(',').includes(option.value));
  const summary = allSelected && all ? all.label :
    selected.length > 1 ? `${selected.length} outlets selected` :
      selected[0]?.label ?? 'Select outlets';

  function toggleOutlet(id, checked) {
    const next = checked ? [...selected.map(option => option.value), id] :
      selected.filter(option => option.value !== id).map(option => option.value);
    if (next.length) onChange(next.join(','));
  }

  return (
    <Menu position="bottom-start" width="target" shadow="sm" closeOnItemClick={false}>
      <Menu.Target>
        <Input {...props} component="button" type="button" pointer w={w} maw="100%"
          aria-label={label} aria-description={summary} disabled={!outlets.length}
          rightSection={<ChevronDown size={14} aria-hidden="true" />} rightSectionPointerEvents="none">
          <Box component="span" display="block" ta="left" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{summary}</Box>
        </Input>
      </Menu.Target>
      <Menu.Dropdown mah="min(18rem, 55dvh)" style={{ overflowY: 'auto' }}>
        {all && <>
          <Menu.CheckboxItem checked={allSelected} onChange={checked => {
            if (checked) onChange('all');
            else if (outlets.length) onChange(outlets.map(option => option.value).join(','));
          }}>{all.label}</Menu.CheckboxItem>
          <Menu.Divider />
        </>}
        {outlets.map(outlet => {
          const checked = selected.includes(outlet);
          return <Menu.CheckboxItem key={outlet.value} checked={checked}
            disabled={checked && selected.length === 1}
            onChange={next => toggleOutlet(outlet.value, next)}>
            {outlet.label}
          </Menu.CheckboxItem>;
        })}
      </Menu.Dropdown>
    </Menu>
  );
}

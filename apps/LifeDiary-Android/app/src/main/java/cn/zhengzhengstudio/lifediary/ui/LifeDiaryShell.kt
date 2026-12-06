package cn.zhengzhengstudio.lifediary.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cn.zhengzhengstudio.lifediary.navigation.LifeDestination

@Composable
fun LifeDiaryShell(
    selected: LifeDestination,
    onSelect: (LifeDestination) -> Unit,
    content: @Composable () -> Unit
) {
    val screenState = rememberSaveableStateHolder()
    Column(modifier = Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            screenState.SaveableStateProvider(selected.name, content)
        }
        LifeDiaryNavBar(selected = selected, onSelect = onSelect)
    }
}

@Composable
private fun LifeDiaryNavBar(selected: LifeDestination, onSelect: (LifeDestination) -> Unit) {
    Column(
        modifier = Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface)
    ) {
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        Row(
            modifier = Modifier.fillMaxWidth().selectableGroup().padding(horizontal = 4.dp),
        ) {
            LifeDestination.entries.forEach { dest ->
                LifeNavItem(dest, dest == selected, { onSelect(dest) }, Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun LifeNavItem(dest: LifeDestination, active: Boolean, onClick: () -> Unit, modifier: Modifier) {
    val activeColor = MaterialTheme.colorScheme.primary
    val idleColor = MaterialTheme.colorScheme.onSurfaceVariant
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
        modifier = modifier
            .selectable(selected = active, onClick = onClick, role = Role.Tab)
            .padding(top = 3.dp, bottom = 6.dp)
    ) {
        Spacer(Modifier.fillMaxWidth(0.5f).height(2.dp)
            .background(if (active) activeColor else MaterialTheme.colorScheme.surface))
        Spacer(Modifier.height(7.dp))
        Icon(
            imageVector = dest.icon,
            contentDescription = null,
            tint = if (active) activeColor else idleColor
        )
        Spacer(modifier = Modifier.height(2.dp))
        Text(
            dest.label,
            style = MaterialTheme.typography.labelSmall,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            color = if (active) activeColor else idleColor
        )
    }
}

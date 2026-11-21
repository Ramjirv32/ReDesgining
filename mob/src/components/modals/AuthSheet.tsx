import React from 'react';
import { Modal, StyleSheet, View } from 'react-native';

import { colors } from '../../theme';
import { LoginForm } from '../auth/LoginForm';

interface Props {
  visible: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function AuthSheet({ visible, onClose, onSuccess }: Props) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <LoginForm
          onClose={onClose}
          onSuccess={() => {
            onClose();
            onSuccess?.();
          }}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.white,
  },
});
